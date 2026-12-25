import Foundation
@testable import Pulpe
import Testing

/// The month screen of the V2 boards: the overrun at the ochre end of the hero gauge, the
/// unplanned movements listed in their kind's section, and the chips counting them.
@Suite(.serialized)
@MainActor
struct BudgetDetailsMonthBoardProjectionTests {
    private func project(
        _ stack: ProjectionTestStack.StoreStack, searchText: String = ""
    ) -> BudgetDetailsScreenState {
        BudgetDetailsProjector.project(
            dataStore: stack.data, filtersStore: stack.filters, syncStore: stack.sync, searchText: searchText
        )
    }

    private func line(_ id: String, _ amount: Decimal, _ kind: TransactionKind = .expense) -> BudgetLine {
        TestDataFactory.createBudgetLine(id: id, name: id, amount: amount, kind: kind)
    }

    private func movement(
        _ id: String,
        _ amount: Decimal,
        on lineId: String? = nil,
        _ kind: TransactionKind = .expense,
        isChecked: Bool = false
    ) -> Transaction {
        TestDataFactory.createTransaction(
            id: id, budgetLineId: lineId, name: id, amount: amount, kind: kind, isChecked: isChecked
        )
    }

    @Test("the overrun sums each expense forecast's excess and the unplanned expenses (board: 108.70)")
    func overrun_matchesTheBoard() {
        let stack = ProjectionTestStack.makeStores()
        stack.data.appendBudgetLine(line("courses", 600))
        stack.data.appendBudgetLine(line("sorties", 200))
        stack.data.appendBudgetLine(line("loyer", 1500))
        stack.data.appendBudgetLine(line("salaire", 5000, .income))
        stack.data.appendBudgetLine(line("epargne", 500, .saving))
        stack.data.appendTransaction(movement("t-courses", Decimal(string: "664.20") ?? 0, on: "courses"))
        stack.data.appendTransaction(movement("t-sorties", 238, on: "sorties"))
        stack.data.appendTransaction(movement("t-loyer", 1500, on: "loyer"))
        stack.data.appendTransaction(movement("t-salaire", 5200, on: "salaire", .income))
        stack.data.appendTransaction(movement("t-epargne", 600, on: "epargne", .saving))
        stack.data.appendTransaction(movement("cafe", Decimal(string: "6.50") ?? 0))
        stack.data.appendTransaction(movement("cadeau", 50, .income))

        #expect(project(stack).hero.overrun == Decimal(string: "108.70"))
    }

    @Test("a month within its forecasts has no overrun")
    func overrun_whenWithinForecasts_isZero() {
        let stack = ProjectionTestStack.makeStores()
        stack.data.appendBudgetLine(line("courses", 600))
        stack.data.appendTransaction(movement("t-courses", 400, on: "courses"))

        #expect(project(stack).hero.overrun == 0)
    }

    @Test("an unplanned movement sits in its kind's section, after the forecasts, and counts in its total")
    func sections_listUnplannedMovementsByKind() throws {
        let stack = ProjectionTestStack.makeStores()
        stack.data.appendBudgetLine(line("courses", 100))
        stack.data.appendTransaction(movement("cafe", Decimal(string: "6.50") ?? 0))
        stack.data.appendTransaction(movement("cadeau", 50, .income))

        let sections = project(stack).sections

        #expect(sections.map(\.kind) == [.income, .expense])
        let expense = try #require(sections.last)
        #expect(expense.free.map(\.transaction.id) == ["cafe"])
        #expect(expense.total == Decimal(string: "106.50"))
        #expect(sections.first?.items.isEmpty == true)
        #expect(sections.first?.free.map(\.transaction.id) == ["cadeau"])
    }

    /// Board `Budget-mois`: each section states what the gauge's legend states.
    @Test("a section's total is the month's, whatever the filter or the search hides", arguments: [
        CheckedFilterOption.unchecked, .all,
    ])
    func sectionTotals_ignoreTheFilter(filter: CheckedFilterOption) {
        let stack = ProjectionTestStack.makeStores(checkedFilter: filter)
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "loyer", amount: 1850, isChecked: true))
        stack.data.appendBudgetLine(line("courses", 600))
        stack.data.appendBudgetLine(line("epargne", 500, .saving))
        stack.data.appendTransaction(movement("t-courses", 650, on: "courses"))
        stack.data.appendTransaction(movement("cafe", 6, isChecked: true))
        stack.data.appendTransaction(movement("prime", 100, .income))

        let totals = { (sections: [BudgetDetailsScreenState.Section]) in
            Dictionary(uniqueKeysWithValues: sections.map { ($0.kind, $0.total) })
        }

        #expect(totals(project(stack).sections) == [.income: 100, .saving: 500, .expense: 2506])
        #expect(totals(project(stack, searchText: "courses").sections) == [.expense: 2506])
    }

    @Test("« À pointer » and « Tout » count the unplanned movements too")
    func checkedCounts_includeUnplannedMovements() {
        let stack = ProjectionTestStack.makeStores()
        stack.data.appendBudgetLine(line("courses", 100))
        stack.data.appendTransaction(movement("cafe", 6))
        stack.data.appendTransaction(movement("pain", 4, isChecked: true))

        let counts = project(stack).checkedCounts

        #expect(counts.unchecked == 2)
        #expect(counts.all == 3)
    }

    @Test("the kind menu leaves out the unplanned movements of the other kinds from the counts")
    func checkedCounts_followTheKindFilter() {
        let stack = ProjectionTestStack.makeStores()
        stack.filters.setTypeFilter(.expense)
        stack.data.appendTransaction(movement("cafe", 6))
        stack.data.appendTransaction(movement("cadeau", 50, .income))

        let counts = project(stack).checkedCounts

        #expect(counts.unchecked == 1)
        #expect(counts.all == 1)
    }

    @Test("under « À pointer », a pointed Revenus keeps the report, beside « Tout est pointé »")
    func uncheckedFilter_keepsTheReportRowWhenIncomeIsPointed() {
        let stack = ProjectionTestStack.makeStores(checkedFilter: .unchecked)
        stack.data.setBudget(TestDataFactory.createBudget(rollover: 340, previousBudgetId: "nov"))
        stack.data.appendBudgetLine(
            TestDataFactory.createBudgetLine(
                id: "salaire", name: "Salaire", amount: 6200, kind: .income, isChecked: true
            )
        )

        let state = project(stack)

        #expect(state.sections.map(\.kind) == [.income])
        #expect(state.sections.first?.items.isEmpty == true)
        #expect(state.canShowEmptyChecked)
    }

    @Test("« Dépassées » shows no report, so a pointed Revenus leaves")
    func overFilter_dropsAnIncomeSectionWithNothingOver() {
        let stack = ProjectionTestStack.makeStores(checkedFilter: .over)
        stack.data.setBudget(TestDataFactory.createBudget(rollover: 340, previousBudgetId: "nov"))
        stack.data.appendBudgetLine(line("salaire", 6200, .income))

        #expect(project(stack).sections.isEmpty)
    }
}
