import Foundation
@testable import Pulpe
import Testing

struct BudgetListPresentationTests {
    private func budget(_ id: String, month: Int, year: Int = 2026) -> BudgetSparse {
        TestDataFactory.createBudgetSparse(id: id, month: month, year: year)
    }

    @Test func sectionsKeepTheCurrentMonthAndTheOnesAheadInOrder() {
        let budgets = [3, 1, 11, 12, 10, 2].map { budget("b\($0)", month: $0) }
        let sections = BudgetListPresentation.sections(
            of: budgets, currentPeriod: BudgetPeriod(month: 11, year: 2026)
        )

        #expect(sections.current.map(\.month) == [11])
        #expect(sections.upcoming.map(\.month) == [12])
    }

    @Test func aPastYearHasNoRowAndAFutureYearIsAllUpcoming() {
        let current = BudgetPeriod(month: 11, year: 2026)
        let past = BudgetListPresentation.sections(of: [budget("a", month: 12, year: 2025)], currentPeriod: current)
        let future = BudgetListPresentation.sections(of: [budget("b", month: 1, year: 2027)], currentPeriod: current)

        #expect(past.current.isEmpty && past.upcoming.isEmpty)
        #expect(future.upcoming.count == 1 && future.current.isEmpty)
    }

    @Test func monthCellsCoverTheYearAndOnlyAPastMissingMonthIsInert() {
        let budgets = [2, 11, 12].map { budget("b\($0)", month: $0) }
        let cells = BudgetListPresentation.monthCells(
            year: 2026, budgets: budgets, currentPeriod: BudgetPeriod(month: 11, year: 2026)
        )

        #expect(cells.map(\.month) == Array(1...12))
        #expect(cells[1].budget?.id == "b2" && cells[1].timing == .past && !cells[1].isInert)
        #expect(cells[0].budget == nil && cells[0].isInert)
        #expect(cells[10].timing == .current && cells[10].budget?.id == "b11")
        #expect(cells[11].timing == .ahead && !cells[11].isInert)
    }

    @Test func aMissingMonthAheadCanStillBeCreated() {
        let cells = BudgetListPresentation.monthCells(
            year: 2027, budgets: [], currentPeriod: BudgetPeriod(month: 11, year: 2026)
        )

        #expect(cells.allSatisfy { $0.timing == .ahead && $0.budget == nil && !$0.isInert })
    }

    @Test func usageMeasuresExpensesAgainstIncomePlusRollover() {
        let sparse = TestDataFactory.createBudgetSparse(totalExpenses: 800, totalIncome: 900, rollover: 100)
        #expect(BudgetListPresentation.usage(of: sparse) == 0.8)
        #expect(BudgetListPresentation.usage(of: TestDataFactory.createBudgetSparse()) == 0)
        #expect(BudgetListPresentation.usageLabel(0.8).contains("80"))
    }

    @Test func templateSubtitleLeadsWithDefaultThenDescriptionThenLineCount() {
        let standard = template(isDefault: true, description: "Ignored")
        let summer = template(isDefault: false, description: "Juillet et août")
        let bare = template(isDefault: false, description: "  ")

        #expect(BudgetListPresentation.templateSubtitle(standard, lineCount: 11)?.contains("11") == true)
        #expect(BudgetListPresentation.templateSubtitle(standard, lineCount: nil)?.contains("Ignored") == false)
        #expect(BudgetListPresentation.templateSubtitle(summer, lineCount: nil) == "Juillet et août")
        #expect(BudgetListPresentation.templateSubtitle(bare, lineCount: nil) == nil)
    }

    private func template(isDefault: Bool, description: String?) -> BudgetTemplate {
        BudgetTemplate(
            id: "t", name: "Mois standard", description: description, userId: nil,
            isDefault: isDefault, createdAt: .distantPast, updatedAt: .distantPast
        )
    }
}
