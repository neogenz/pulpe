import XCTest

/// A list beside the page it opens, as on the open iPhone Duo: the eye and the avatar act on the
/// whole app, so the page's side carries them, once.
@MainActor
final class TwoPanesUITests: XCTestCase {
    private var app = XCUIApplication()

    override func setUp() {
        super.setUp()
        continueAfterFailure = false
    }

    func testTheEyeAndTheAvatarSitOverTheMonthNotOverTheList() {
        launch("UITEST_BUDGET_PREVIOUS_MONTH")
        let listTitle = app.staticTexts["Budgets"].firstMatch
        XCTAssertTrue(app.buttons["budgetMonthMenu"].waitForExistence(timeout: 15), app.debugDescription)
        XCTAssertTrue(listTitle.exists, app.debugDescription)
        attachScreenshot("two-panes-budgets")

        assertOneEyeAndOneAvatar()
        // The list has no bar of its own: its title starts beside the page's buttons.
        XCTAssertLessThan(listTitle.frame.minY, app.buttons["homeAccountButton"].frame.maxY)

        // A pushed page shows neither, as on an iPhone; coming back brings them again.
        let report = app.buttons["budgetRolloverRow"].firstMatch
        XCTAssertTrue(report.waitForExistence(timeout: 5), app.debugDescription)
        report.tap()
        XCTAssertTrue(app.backButton.waitForExistence(timeout: 5), app.debugDescription)
        XCTAssertTrue(app.buttons["homeAccountButton"].waitForNonExistence(timeout: 5), app.debugDescription)
        XCTAssertFalse(app.buttons["homeAmountsToggle"].exists)

        app.backButton.tap()
        XCTAssertTrue(app.buttons["homeAccountButton"].waitForExistence(timeout: 5), app.debugDescription)
        assertOneEyeAndOneAvatar()
    }

    /// Folding rebuilds the month's page: the sheet it had open comes back on the new one.
    func testASheetOpenOnTheMonthSurvivesFoldingAndUnfolding() {
        launch("UITEST_BUDGET_PREVIOUS_MONTH")
        let calculation = app.buttons["budgetCalculationLink"].firstMatch
        XCTAssertTrue(calculation.waitForExistence(timeout: 15), app.debugDescription)
        calculation.tap()
        let close = app.buttons["sheetCloseButton"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5), app.debugDescription)

        for posture in ["folded", "unfolded"] {
            XCUIDevice.shared.press(.home)
            app.activate()
            XCTAssertTrue(close.waitForExistence(timeout: 10), "\(posture)\n\(app.debugDescription)")
            attachScreenshot("two-panes-sheet-\(posture)")
        }

        // Closed once, it is closed for good.
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5), app.debugDescription)
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(app.backButton.waitForExistence(timeout: 10), app.debugDescription)
        XCTAssertFalse(close.waitForExistence(timeout: 2), app.debugDescription)
    }

    /// The month's row is cut off at the bottom but its cell shows in the grid: nothing to reveal.
    func testUnfoldingLeavesAListThatShowsTheMonthWhereItIs() {
        launch("UITEST_BUDGET_CURRENT_MONTH", height: 400)
        for posture in ["opened", "unfolded"] {
            let title = app.staticTexts["Budgets"].firstMatch
            let january = app.descendants(matching: .any)
                .matching(NSPredicate(format: "identifier MATCHES %@", "budgetMonthCell-.*-1")).firstMatch
            XCTAssertTrue(app.buttons["budgetMonthMenu"].waitForExistence(timeout: 15), app.debugDescription)
            XCTAssertTrue(january.waitForExistence(timeout: 5), app.debugDescription)
            // Past the reveal's animation.
            Thread.sleep(forTimeInterval: 1)
            attachScreenshot("two-panes-list-\(posture)")
            XCTAssertGreaterThan(january.frame.minY, title.frame.maxY, posture)
            guard posture == "opened" else { return }
            for _ in 1...2 {
                XCUIDevice.shared.press(.home)
                app.activate()
            }
        }
    }

    // One method per tab: `continueAfterFailure = false` would hide the tabs after a failing one.

    func testBudgetsWithoutAMonthShowNeither() {
        assertEmptyTabShowsNeither(tab: "budgets", emptyPage: "Choisis un mois")
    }

    func testGoalsWithoutAGoalShowNeither() {
        assertEmptyTabShowsNeither(tab: "savings-goals", emptyPage: "Choisis un objectif")
    }

    func testTemplatesWithoutAModelShowNeither() {
        assertEmptyTabShowsNeither(tab: "templates", emptyPage: "Choisis un modèle")
    }

    private func assertEmptyTabShowsNeither(tab: String, emptyPage: String) {
        launch("UITEST_CONTEXTUAL_CREATION_HOME", tab: tab)
        XCTAssertTrue(app.staticTexts[emptyPage].waitForExistence(timeout: 15), app.debugDescription)
        attachScreenshot("two-panes-empty-\(tab)")
        XCTAssertFalse(app.buttons["homeAccountButton"].exists, app.debugDescription)
        XCTAssertFalse(app.buttons["homeAmountsToggle"].exists, app.debugDescription)
    }

    private func assertOneEyeAndOneAvatar() {
        for identifier in ["homeAmountsToggle", "homeAccountButton"] {
            let matches = app.buttons.matching(identifier: identifier)
            XCTAssertEqual(matches.count, 1, "\(identifier)\n\(app.debugDescription)")
            // The middle of the window is past the list, a third of it at most.
            XCTAssertGreaterThan(matches.firstMatch.frame.minX, app.windows.firstMatch.frame.midX, identifier)
        }
    }

    /// The open Duo held sideways is 665pt high.
    private func launch(_ scenario: String, tab: String? = nil, height: Int = 665) {
        app = XCUIApplication()
        app.launchArguments = [
            "-\(scenario)", "-pulpe.feature_flags.net_worth", "NO", "-hasSeenSavingsGoalsIntro", "YES",
        ]
        app.launchEnvironment["UITEST_SCENARIO"] = scenario
        app.launchEnvironment["UITEST_TWO_PANES"] = String(height)
        if let tab {
            // The production tab container, opened on this tab with no data behind it.
            app.launchEnvironment["UITEST_HOME_SKELETON"] = "1"
            app.launchEnvironment["UITEST_CAPTURE_TAB"] = tab
        }
        app.launch()
    }

    private func attachScreenshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
