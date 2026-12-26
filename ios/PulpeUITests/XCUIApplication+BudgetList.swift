import XCTest

extension XCUIApplication {
    /// The element that opens a month from the budgets list. A month still lived has its row;
    /// a closed one only its cell in the year grid, and the UI-test seeds sit in 2026, closed
    /// once the clock passes them.
    func budgetMonthRow(_ budgetId: String, timeout: TimeInterval = 15) -> XCUIElement {
        let rowId = "budgetMonthRow-\(budgetId)"
        let cellId = "budgetMonthCell-\(budgetId)"
        // Whichever appears first says which: the row of a month still lived, or the cell.
        _ = buttons
            .matching(NSPredicate(format: "identifier == %@ OR identifier == %@", rowId, cellId))
            .firstMatch
            .waitForExistence(timeout: timeout)
        let row = buttons[rowId]
        return row.exists ? row : buttons[cellId]
    }
}
