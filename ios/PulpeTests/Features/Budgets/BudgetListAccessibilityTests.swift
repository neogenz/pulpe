import Foundation
@testable import Pulpe
import SwiftUI
import Testing

struct BudgetListAccessibilityTests {
    // MARK: - Year grid columns

    @Test func yearGridColumns_defaultTextSize_keepsFour() {
        #expect(YearMonthGrid.columns(for: .large) == 4)
    }

    @Test func yearGridColumns_accessibilityTextSize_dropsToTwo() {
        #expect(YearMonthGrid.columns(for: .accessibility1) == 2)
        #expect(YearMonthGrid.columns(for: .accessibility5) == 2)
    }

    // MARK: - Remaining Amount Formatting (used in accessibility labels)

    @Test func chfPositiveAmountIncludesNoSign() {
        let amount: Decimal = 5158.70
        let formatted = amount.asCurrency(.chf)

        #expect(!formatted.hasPrefix("-"))
        #expect(formatted.contains("5"))
    }

    @Test func chfNegativeAmountIncludesMinusSign() {
        let amount: Decimal = -1970.90
        let formatted = amount.asCurrency(.chf)

        #expect(formatted.contains("-"))
    }

    @Test func chfZeroAmountFormatsCorrectly() {
        let amount: Decimal = 0
        let formatted = amount.asCurrency(.chf)

        #expect(!formatted.isEmpty)
    }

    @Test func adaptiveBudgetAmountKeepsCentsWithoutNoisyZeros() {
        #expect(Decimal(5_000).asCurrency(.chf) == "5’000 CHF")
        #expect(Decimal(string: "0.05")?.asCurrency(.chf) == "0.05 CHF")
        #expect(Decimal(string: "0.05")?.asCurrency(.eur) == "0,05 €")
    }

    // MARK: - Month row identifiers (The One Ledger Rule)

    @Test func monthRow_identifierFollowsBudgetId() {
        let budget = TestDataFactory.createBudgetSparse(month: 3, year: 2026)
        #expect(BudgetMonthRow.accessibilityIdentifier(for: budget) == "budgetMonthRow-\(budget.id)")
    }

    @Test func monthRow_currentMonthCarriesSelectedTrait() {
        #expect(BudgetMonthRow.accessibilityTraits(isCurrent: true).contains(.isSelected))
        #expect(!BudgetMonthRow.accessibilityTraits(isCurrent: false).contains(.isSelected))
    }

    @Test func generationAnnouncementIncludesCreatedAndSkippedZeroCounts() {
        let response = BudgetGenerateResponse(
            budgets: [],
            skippedMonths: [
                BudgetPeriod(month: 9, year: 2026),
                BudgetPeriod(month: 10, year: 2026),
            ]
        )
        let message = BudgetGenerationResultAnnouncement.message(for: response)

        #expect(message.contains("0"))
        #expect(message.contains("2"))
    }
}
