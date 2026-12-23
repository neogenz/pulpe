import XCTest

@MainActor
final class SignupPinUITests: XCTestCase {
    /// The PIN page covers the whole sign-up: « Se déconnecter » is its only way out.
    func testSignOutAsksThenReturnsToWelcome() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-UITEST_SIGNUP_PIN", "-AppleLanguages", "(fr)"]
        app.launch()

        let title = app.staticTexts["Choisis ton code PIN"]
        let signOut = app.buttons["Se déconnecter"]
        XCTAssertTrue(title.waitForExistence(timeout: 10), "The sign-up should resume on its PIN page")

        signOut.tap()
        app.alerts.buttons["Rester"].tap()
        XCTAssertTrue(title.waitForExistence(timeout: 5), "« Rester » should keep the PIN page")

        signOut.tap()
        app.alerts.buttons["Recommencer"].tap()
        XCTAssertTrue(
            app.buttons["S'inscrire avec email"].waitForExistence(timeout: 10),
            "« Recommencer » should return to the welcome page"
        )
        XCTAssertFalse(title.exists)
    }
}
