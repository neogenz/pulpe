import XCTest

// Copied into ios/PulpeUITests only for the duration of landing-capture.sh: axe cannot
// drive the simulator under Xcode 27, so XCUITest signs in and takes the screenshots.
@MainActor
final class LandingCaptureUITests: XCTestCase {
    private let env = ProcessInfo.processInfo.environment

    override func setUp() {
        continueAfterFailure = false
    }

    func testCaptureLandingScreens() throws {
        let home = launch(tab: nil)
        unlock(home, until: home.descendants(matching: .any)["home-balance-chart"])
        save(home, "ios-accueil.png")

        let year = launch(tab: "budgets")
        unlock(year, until: year.descendants(matching: .any)["yearRecapAmount"])
        year.buttons["2027"].firstMatch.tap()
        save(year, "ios-annee.png")

        let july = year.descendants(matching: .any).matching(NSPredicate(
            format: "identifier BEGINSWITH 'budgetMonthRow-' AND label CONTAINS[c] 'juillet'"
        )).firstMatch
        XCTAssertTrue(july.waitForExistence(timeout: 10), year.debugDescription)
        july.tap()
        XCTAssertTrue(year.descendants(matching: .any)["budgetDetailHeroAmount"].waitForExistence(timeout: 15))
        dismissTips(year)
        save(year, "ios-juillet.png")

        // Same month, scrolled to its Dépenses so the one-off Impôts line shows.
        let taxes = year.staticTexts["Impôts"].firstMatch
        for _ in 0..<4 where !(taxes.exists && taxes.isHittable) {
            year.swipeUp(velocity: .slow)
        }
        dismissTips(year)
        save(year, "ios-juillet-depenses.png")
    }

    /// TipKit has no launch switch here: close any tip popover; closing persists, so it stays gone.
    private func dismissTips(_ app: XCUIApplication) {
        sleep(2)
        let close = app.buttons.matching(NSPredicate(format: "label IN %@", ["Fermer", "Close"])).firstMatch
        if close.exists { close.tap() }
    }

    private func launch(tab: String?) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(fr)", "-AppleLocale", "fr_CH",
                               "-hasSeenSavingsGoalsIntro", "YES"]
        if let tab { app.launchEnvironment["UITEST_CAPTURE_TAB"] = tab }
        app.launch()
        return app
    }

    /// Walks whatever stands before the target (welcome, login, PIN) and fails with the tree.
    private func unlock(_ app: XCUIApplication, until target: XCUIElement) {
        let any = app.descendants(matching: .any)
        let deadline = Date().addingTimeInterval(90)
        while Date() < deadline {
            if target.exists { return }
            // The login sheet sits over the welcome page, whose button stays in the tree:
            // test the sheet first, a tap behind it would dismiss it.
            if any["email"].exists, any["password"].exists {
                type(env["PULPE_CAPTURE_EMAIL"] ?? "", into: any["email"].firstMatch, app)
                type(env["PULPE_CAPTURE_PASSWORD"] ?? "", into: any["password"].firstMatch, app)
                any["loginButton"].firstMatch.tap()
                sleep(4)
            } else if any["existingAccountButton"].exists {
                any["existingAccountButton"].firstMatch.tap()
                sleep(2)
            } else if any["pinEntryRoot"].exists {
                // Digits typed as soon as the pad appears drop the first one: let it settle.
                sleep(2)
                for digit in env["PULPE_CAPTURE_PIN"] ?? "" {
                    app.buttons[String(digit)].firstMatch.tap()
                    usleep(300_000)
                }
                sleep(3)
            }
            usleep(500_000)
        }
        XCTFail("Never reached \(target): \(app.debugDescription)")
    }

    /// The identifier can land on the field's container, so type into whatever has focus.
    private func type(_ text: String, into field: XCUIElement, _ app: XCUIApplication) {
        field.tap()
        sleep(1)
        app.typeText(text)
    }

    /// Lets the numbers and animations settle, then writes the full-resolution PNG.
    private func save(_ app: XCUIApplication, _ name: String) {
        sleep(3)
        let directory = URL(fileURLWithPath: env["CAPTURE_OUTPUT_DIR"] ?? NSTemporaryDirectory())
        let data = XCUIScreen.main.screenshot().pngRepresentation
        XCTAssertNoThrow(try data.write(to: directory.appendingPathComponent(name)))
    }
}
