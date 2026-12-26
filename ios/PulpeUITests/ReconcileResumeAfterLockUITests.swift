import XCTest

/// PUL-395: « Comparer avec mes comptes » comes back after the PIN with the balance typed before
/// the lock, even when my accounts take seconds to load. The lock's teardown shows « Le calcul »
/// again for a moment, which takes the resume and opens a comparison still loading: that one
/// must hand the resume back when it goes away.
@MainActor
final class ReconcileResumeAfterLockUITests: XCTestCase {
    private static let scenario = "UITEST_NET_WORTH_ACCOUNTS"

    override func setUp() {
        super.setUp()
        continueAfterFailure = false
    }

    func testComparisonComesBackAfterTheLockWhenAccountsLoadSlowly() {
        let app = XCUIApplication()
        app.launchArguments = ["-\(Self.scenario)", "-AppleLanguages", "(fr)"]
        app.launchEnvironment["UITEST_SCENARIO"] = Self.scenario
        app.launchEnvironment["UITEST_NET_WORTH_SCREEN"] = "reconcileResume"
        app.launch()

        let calculation = app.buttons["homeHeroMetrics"]
        XCTAssertTrue(calculation.waitForExistence(timeout: 15), app.debugDescription)
        calculation.tap()
        let compare = app.buttons["reconcileAccountsButton"]
        XCTAssertTrue(compare.waitForExistence(timeout: 10), app.debugDescription)
        compare.tap()
        let balance = app.textFields["Solde du compte 1"]
        XCTAssertTrue(balance.waitForExistence(timeout: 10), app.debugDescription)
        balance.tap()
        balance.typeText("4321")

        XCUIDevice.shared.press(.home)
        app.activate()
        let unlock = app.buttons["uitestUnlock"]
        XCTAssertTrue(unlock.waitForExistence(timeout: 10), app.debugDescription)
        unlock.tap()

        let typed = NSPredicate(format: "label == 'Solde du compte 1' AND value == '4\u{2019}321'")
        let restored = app.textFields.matching(typed).firstMatch
        XCTAssertTrue(restored.waitForExistence(timeout: 15), "No comparison after the PIN\n\(app.debugDescription)")
    }
}
