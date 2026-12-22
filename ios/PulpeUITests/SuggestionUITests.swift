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
}
