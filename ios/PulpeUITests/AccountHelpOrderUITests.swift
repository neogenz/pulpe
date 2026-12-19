import XCTest

@MainActor
final class AccountHelpOrderUITests: XCTestCase {
    func testHelpRowsAreInTheExpectedOrder() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-UITEST_LANGUAGE_SETTINGS", "-AppleLanguages", "(fr)"]
        app.launchEnvironment["UITEST_SCENARIO"] = "UITEST_LANGUAGE_SETTINGS"
        app.launchEnvironment["UITEST_FEEDBACK"] = "1"
        app.launch()

        let identifiers = ["openSuggestion", "openSupport", "openFeedback", "rateOnAppStore", "openWhatsNew"]
        let rows = identifiers.map { app.descendants(matching: .any)[$0] }
        for row in rows {
            for _ in 0..<5 where !row.exists {
                app.swipeUp()
            }
            XCTAssertTrue(row.exists, "Missing row \(row.identifier)")
        }

        let positions = rows.map(\.frame.minY)
        XCTAssertEqual(positions, positions.sorted(), "Order differs: \(identifiers) at \(positions)")
        XCTAssertEqual(Set(positions).count, identifiers.count)
    }
}
