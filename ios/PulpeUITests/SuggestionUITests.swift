import XCTest

@MainActor
final class SuggestionUITests: XCTestCase {
    func testSendingASuggestionClosesTheSheetAndShowsTheToast() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-UITEST_LANGUAGE_SETTINGS", "-AppleLanguages", "(fr)"]
        app.launchEnvironment["UITEST_SCENARIO"] = "UITEST_LANGUAGE_SETTINGS"
        app.launchEnvironment["UITEST_FEEDBACK"] = "1"
        app.launchEnvironment["UITEST_SUGGESTION"] = "1"
        app.launch()

        let open = app.buttons["openSuggestion"]
        for _ in 0..<5 where !open.isHittable {
            app.swipeUp()
        }
        open.tap()

        let chip = app.buttons["suggestionCategory.question"]
        XCTAssertTrue(chip.waitForExistence(timeout: 10), app.debugDescription)
        chip.tap()
        XCTAssertTrue(chip.isSelected)

        let send = app.buttons["suggestionSend"]
        XCTAssertFalse(send.isEnabled)
        let field = app.textFields["suggestionMessage"]
        field.tap()
        field.typeText("Comment exporter mes budgets ?")
        XCTAssertTrue(send.isEnabled)
        send.tap()

        XCTAssertTrue(app.staticTexts["Merci ! Ton message est bien arrivé. Je te réponds par e-mail."]
            .waitForExistence(timeout: 10), app.debugDescription)
        XCTAssertFalse(field.exists)
    }

    /// Taller than the room over the keyboard, the field hid the very line being written.
    func testALongMessageKeepsItsLastLineAboveTheKeyboardAtAccessibilityTextSize() {
        let app = openAtAccessibilityTextSize()
        let field = app.textFields["suggestionMessage"]
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 10), app.debugDescription)
        field.typeText(String(repeating: "Un message assez long pour plusieurs lignes. ", count: 6))
        // Whole under the bar means whole above the keyboard: the form centres it in between.
        XCTAssertGreaterThanOrEqual(field.frame.minY, app.navigationBars.firstMatch.frame.maxY)
        XCTAssertLessThan(field.frame.maxY, app.keyboards.firstMatch.frame.minY - 44)
    }

    func testFormStaysUsableAtAccessibilityTextSizeAndKeepsAMessageThatDidNotLeave() throws {
        let app = openAtAccessibilityTextSize()

        // The sheet opens on its field: what is typed shows above the keyboard.
        let field = app.textFields["suggestionMessage"]
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 10), app.debugDescription)
        field.typeText("Clair 😀 et utile")
        XCTAssertTrue(field.isHittable, app.debugDescription)
        XCTAssertLessThan(field.frame.minY, keyboard.frame.minY - 44)

        let send = app.buttons["suggestionSend"]
        for _ in 0..<8 where !send.isHittable { app.swipeUp() }
        send.tap()
        let error = app.descendants(matching: .any)["suggestionError"].firstMatch
        XCTAssertTrue(error.waitForExistence(timeout: 30), app.debugDescription)
        XCTAssertTrue(keyboard.waitForNonExistence(timeout: 5), "the keyboard hides why the message did not leave")
        XCTAssertEqual(field.value as? String, "Clair 😀 et utile")

        try app.performAccessibilityAudit(for: [
            .dynamicType, .hitRegion, .sufficientElementDescription, .textClipped, .trait,
        ])
    }

    private func openAtAccessibilityTextSize() -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        // The sheet takes the phone's own text size, not the one the harness forces on the page.
        app.launchArguments = [
            "-UITEST_LANGUAGE_SETTINGS", "-AppleLanguages", "(fr)",
            "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL",
        ]
        app.launchEnvironment["UITEST_SCENARIO"] = "UITEST_LANGUAGE_SETTINGS"
        app.launchEnvironment["UITEST_FEEDBACK"] = "1"
        app.launchEnvironment["UITEST_DYNAMIC_TYPE"] = "accessibility3"
        // Nobody listens there: the message cannot leave.
        app.launchEnvironment["API_BASE_URL"] = "http://127.0.0.1:9/api/v1"
        app.launch()

        let open = app.buttons["openSuggestion"]
        for _ in 0..<8 where !open.isHittable { app.swipeUp() }
        open.tap()
        return app
    }
}
