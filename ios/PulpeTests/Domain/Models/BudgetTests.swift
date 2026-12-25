import Foundation
@testable import Pulpe
import Testing

struct BudgetTests {
    // MARK: - Month/Year Display

    @Test func monthYearFormatsCorrectly() {
        // Arrange
        let budget = TestDataFactory.createBudget(month: 1, year: 2025)

        // Act
        let result = budget.monthYear

        // Assert
        #expect(result.contains("Janvier") || result.contains("janvier"))
        #expect(result.contains("2025"))
    }

    @Test func shortMonthYearFormatsCorrectly() {
        // Arrange
        let budget = TestDataFactory.createBudget(month: 12, year: 2024)

        // Act
        let result = budget.shortMonthYear

        // Assert
        #expect(result.contains("Déc") || result.contains("déc"))
        #expect(result.contains("2024"))
    }

    @Test func monthYearWithEdgeCaseMonthAutoCorrects() {
        // Arrange
        // Note: Calendar auto-corrects invalid months (month 0 becomes previous year's December)
        let budget = TestDataFactory.createBudget(month: 13, year: 2025)

        // Act
        let result = budget.monthYear

        // Assert
        // Month 13 gets auto-corrected to January 2026 by Calendar
        #expect(result.contains("2026"))
    }
}
