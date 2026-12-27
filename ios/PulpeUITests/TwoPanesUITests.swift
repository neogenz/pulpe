import XCTest

/// A list beside the page it opens, as on the open iPhone Duo: the eye and the avatar act on the
/// whole app, so the page's side carries them, once. Run it on an ordinary iPhone simulator, where
/// the harness draws the open Duo inside the window; on an iPhone Duo simulator several of these
/// tests fail, on main too, so a failure there does not show an app defect by itself.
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
        // The list has no bar of its own: its title is level with the page's buttons.
        XCTAssertEqual(listTitle.frame.midY, app.buttons["homeAccountButton"].frame.midY, accuracy: 3)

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

    /// The open Duo's accueil: the month titles its own pane, not the bar, and the curve goes
    /// down to the bottom of the screen.
    func testTheHomeTitleAndCurveFillTheLeftPane() {
        launch("UITEST_CONTEXTUAL_CREATION_HOME")
        let curve = app.descendants(matching: .any)["home-balance-chart"].firstMatch
        XCTAssertTrue(curve.waitForExistence(timeout: 15), app.debugDescription)
        Thread.sleep(forTimeInterval: 1)
        attachScreenshot("two-panes-home")

        let titles = app.staticTexts.matching(NSPredicate(format: "label MATCHES %@", ".+, Jour \\d+ sur \\d+"))
        XCTAssertEqual(titles.count, 1, app.debugDescription)
        let title = titles.firstMatch.frame
        XCTAssertFalse(app.navigationBars.staticTexts[titles.firstMatch.label].exists, app.debugDescription)
        // Centred over the pane the curve spans, level with the avatar.
        XCTAssertEqual(title.midX, curve.frame.midX, accuracy: 2)
        XCTAssertEqual(title.midY, app.buttons["homeAccountButton"].frame.midY, accuracy: 3)

        let bottom = app.descendants(matching: .any)["twoPanesBottom"].firstMatch.frame.maxY
        XCTAssertEqual(curve.frame.maxY, bottom, accuracy: 1)
        XCTAssertEqual(curve.frame.minX, 0, accuracy: 1)

        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(app.navigationBars.staticTexts[titles.firstMatch.label].waitForExistence(timeout: 10),
                      app.debugDescription)
    }

    /// « À ce rythme… » is already in « Le calcul »: the pane leaves it out, the folded Duo keeps it.
    func testThePaceSentenceStaysOffTheLeftPane() {
        launch("UITEST_CONTEXTUAL_CREATION_HOME", environment: ["UITEST_CHART_STATE": "gain"])
        XCTAssertTrue(app.staticTexts["homeHeroVerdict"].waitForExistence(timeout: 15), app.debugDescription)
        XCTAssertFalse(app.staticTexts["homeHeroRhythm"].exists, app.debugDescription)
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(app.staticTexts["homeHeroRhythm"].waitForExistence(timeout: 10), app.debugDescription)
    }

    /// The loading page keeps the two panes, so nothing jumps when the month lands.
    func testTheHomeLoadsInItsTwoPanes() {
        launch("UITEST_CONTEXTUAL_CREATION_HOME", tab: "home")
        let skeleton = app.descendants(matching: .any)["homeSkeletonRoot"].firstMatch
        XCTAssertTrue(skeleton.waitForExistence(timeout: 15), app.debugDescription)
        attachScreenshot("two-panes-home-skeleton")
        // Only the lists on the right scroll, past the pane that will hold the figure.
        let lists = app.scrollViews["homeSkeletonRoot"].firstMatch
        XCTAssertGreaterThan(lists.frame.minX, app.windows.firstMatch.frame.width / 3, app.debugDescription)
        XCTAssertFalse(app.navigationBars.staticTexts["Accueil"].exists, app.debugDescription)
    }

    func testTheLeftPaneNeverOverlapsAcrossStatesAndPostures() {
        let cases = [
            PaneCase(name: "plan", chart: "onPlan"),
            PaneCase(name: "gain", chart: "gain"),
            PaneCase(name: "short", chart: "deficit"),
            PaneCase(name: "short-late", chart: "lateDeficit"),
            PaneCase(name: "hidden", chart: "gain", environment: ["UITEST_AMOUNTS_HIDDEN": "1"]),
            PaneCase(name: "first-day", chart: "firstDay"),
            PaneCase(name: "no-curve", chart: "noCurve"),
            PaneCase(name: "dark", chart: "deficit", environment: ["UITEST_COLOR_SCHEME": "dark"]),
            PaneCase(name: "upright", chart: "gain", width: 665, height: 950),
            PaneCase(name: "large-text", chart: "gain", environment: ["UITEST_DYNAMIC_TYPE": "accessibility3"]),
            PaneCase(name: "low-window", chart: "deficit", height: 440),
        ]
        for item in cases {
            launch(
                "UITEST_CONTEXTUAL_CREATION_HOME", height: item.height, width: item.width,
                environment: item.environment.merging(["UITEST_CHART_STATE": item.chart]) { own, _ in own }
            )
            let link = app.buttons["homeHeroMetrics"]
            XCTAssertTrue(link.waitForExistence(timeout: 15), app.debugDescription)
            Thread.sleep(forTimeInterval: 0.5)
            attachScreenshot("two-panes-home-\(item.name)")
            let curve = app.descendants(matching: .any)["home-balance-chart"].firstMatch
            guard item.name != "no-curve" else {
                XCTAssertFalse(curve.exists, app.debugDescription)
                continue
            }
            XCTAssertLessThanOrEqual(link.frame.maxY, curve.frame.minY + 1, item.name)
        }
    }

    // One method per tab: `continueAfterFailure = false` would hide the tabs after a failing one.

    func testBudgetsWithoutAMonthShowNeither() {
        assertEmptyTabShowsNeither(tab: "budgets")
    }

    func testGoalsWithoutAGoalShowNeither() {
        assertEmptyTabShowsNeither(tab: "savings-goals")
    }

    func testTemplatesWithoutAModelShowNeither() {
        assertEmptyTabShowsNeither(tab: "templates")
    }

    /// The list could not load: nothing stands beside it, not even a word.
    private func assertEmptyTabShowsNeither(tab: String) {
        launch("UITEST_CONTEXTUAL_CREATION_HOME", tab: tab)
        XCTAssertTrue(app.buttons["Réessayer"].waitForExistence(timeout: 15), app.debugDescription)
        attachScreenshot("two-panes-empty-\(tab)")
        XCTAssertFalse(app.buttons["homeAccountButton"].exists, app.debugDescription)
        XCTAssertFalse(app.buttons["homeAmountsToggle"].exists, app.debugDescription)
        let words = app.staticTexts.allElementsBoundByIndex.filter { $0.frame.minX > app.windows.firstMatch.frame.midX }
        XCTAssertTrue(words.isEmpty, app.debugDescription)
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
    private func launch(
        _ scenario: String, tab: String? = nil, height: Int = 665, width: Int = 950, environment: [String: String] = [:]
    ) {
        app = XCUIApplication()
        app.launchArguments = [
            "-\(scenario)", "-pulpe.feature_flags.net_worth", "NO", "-hasSeenSavingsGoalsIntro", "YES",
        ]
        app.launchEnvironment["UITEST_SCENARIO"] = scenario
        app.launchEnvironment["UITEST_TWO_PANES"] = String(height)
        app.launchEnvironment["UITEST_TWO_PANES_WIDTH"] = String(width)
        app.launchEnvironment.merge(environment) { _, new in new }
        if environment["UITEST_CHART_STATE"] != nil { app.launchEnvironment["UITEST_HOME_CHART_MATRIX"] = "1" }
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

private struct PaneCase {
    let name: String
    let chart: String
    var environment: [String: String] = [:]
    var width = 950
    var height = 665
}
