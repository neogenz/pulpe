import Foundation
@testable import Pulpe
import Testing

/// Pure-function tests for `BudgetDetailsProjector.project(...)`.
///
/// These verify the contract of `BudgetDetailsScreenState`: canonical section
/// order, pre-computed indices, free transactions partition. No UI involvement,
/// no Observation tracking — just the static derivation function.
///
/// `.serialized` because the stores read `UserDefaults` filter prefs and
/// pre-populate from the shared `BudgetDetailCache.shared` singleton; we
/// reset both before each test so cases don't bleed.
///
/// Pointage-specific tests (checked tick hash, "Tout est pointé") live in
/// `BudgetDetailsCheckedProjectionTests`; shared setup lives in `ProjectionTestStack`.
@Suite(.serialized)
@MainActor
struct BudgetDetailsScreenStateProjectionTests {
    // MARK: - Basic shape

    @Test
    func project_emptyBudget_producesEmptyState() {
        let stack = ProjectionTestStack.makeStores()

        let state = BudgetDetailsProjector.project(
            dataStore: stack.data,
            filtersStore: stack.filters,
            syncStore: stack.sync
        )

        #expect(state.sections.isEmpty)
        #expect(state.consumptionByLineId.isEmpty)
        #expect(state.transactionsByLineId.isEmpty)
    }

    @Test
    func project_threeKinds_producesCanonicalOrder() {
        let stack = ProjectionTestStack.makeStores()
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "expense-1", kind: .expense))
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "income-1", kind: .income))
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "saving-1", kind: .saving))

        let state = BudgetDetailsProjector.project(
            dataStore: stack.data,
            filtersStore: stack.filters,
            syncStore: stack.sync
        )

        let kinds = state.sections.map(\.kind)
        #expect(kinds == [.income, .saving, .expense])
    }

    // MARK: - Filters

    @Test
    func project_typeFilterIncome_dropsOtherKinds() {
        let stack = ProjectionTestStack.makeStores()
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "income-1", kind: .income))
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "expense-1", kind: .expense))
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "saving-1", kind: .saving))
        stack.filters.setTypeFilter(.income)

        let state = BudgetDetailsProjector.project(
            dataStore: stack.data,
            filtersStore: stack.filters,
            syncStore: stack.sync
        )

        #expect(state.sections.count == 1)
        #expect(state.sections.first?.kind == .income)
    }

    @Test
    func project_checkedFilterUnchecked_dropsCheckedItems() {
        let stack = ProjectionTestStack.makeStores(checkedFilter: .unchecked)
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "checked", kind: .expense, isChecked: true))
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "unchecked", kind: .expense, isChecked: false))

        let state = BudgetDetailsProjector.project(
            dataStore: stack.data,
            filtersStore: stack.filters,
            syncStore: stack.sync
        )

        let visibleIds = state.sections.flatMap { section in section.items.map(\.line.id) }
        #expect(visibleIds == ["unchecked"])

        #expect(state.checkedCounts.unchecked == 1)
        #expect(state.checkedCounts.all == 2)
    }

    // MARK: - Indexed lookups

    @Test
    func project_consumptionByLineId_preComputed() {
        let stack = ProjectionTestStack.makeStores()
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "line-1", amount: 1000, kind: .expense))
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "line-2", amount: 500, kind: .income))
        stack.data.appendTransaction(
            TestDataFactory.createTransaction(
                id: "tx-1", budgetLineId: "line-1", amount: 250, kind: .expense
            )
        )

        let state = BudgetDetailsProjector.project(
            dataStore: stack.data,
            filtersStore: stack.filters,
            syncStore: stack.sync
        )

        #expect(state.consumptionByLineId["line-1"]?.allocated == 250)
        #expect(state.consumptionByLineId["line-1"]?.available == 750)
        #expect(state.consumptionByLineId["line-2"]?.allocated == 0)
        #expect(state.consumptionByLineId["line-2"]?.available == 500)
    }

    @Test
    func project_transactionsByLineId_sortedDescByDate() throws {
        let stack = ProjectionTestStack.makeStores()
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "line-1"))

        let older = Transaction(
            id: "old",
            budgetId: "test-budget",
            budgetLineId: "line-1",
            name: "Old",
            amount: 10,
            kind: .expense,
            transactionDate: Date(timeIntervalSince1970: 1_700_000_000),
            category: nil,
            checkedAt: nil,
            createdAt: Date(),
            updatedAt: Date()
        )
        let newer = Transaction(
            id: "new",
            budgetId: "test-budget",
            budgetLineId: "line-1",
            name: "New",
            amount: 20,
            kind: .expense,
            transactionDate: Date(timeIntervalSince1970: 1_710_000_000),
            category: nil,
            checkedAt: nil,
            createdAt: Date(),
            updatedAt: Date()
        )
        stack.data.appendTransaction(older)
        stack.data.appendTransaction(newer)

        let state = BudgetDetailsProjector.project(
            dataStore: stack.data,
            filtersStore: stack.filters,
            syncStore: stack.sync
        )

        let txs = try #require(state.transactionsByLineId["line-1"])
        #expect(txs.map(\.id) == ["new", "old"])
    }

    // MARK: - Pager

    @Test
    func pagerMonths_sortedAndDropsNilMonth() {
        ProjectionTestStack.resetEnvironment()
        // After the reset: the store reads the list from the cache when it is created.
        BudgetDetailCache.shared.storeAllBudgets([
            TestDataFactory.createBudgetSparse(id: "b3", month: 3, year: 2026),
            TestDataFactory.createBudgetSparse(id: "b1", month: 12, year: 2025),
            TestDataFactory.createBudgetSparse(id: "bnil", month: nil, year: 2026),
            TestDataFactory.createBudgetSparse(id: "b2", month: 1, year: 2026),
        ])

        #expect(BudgetDataStore(budgetId: "test-budget").pagerMonths.map(\.id) == ["b1", "b2", "b3"])

        ProjectionTestStack.resetEnvironment()
    }

    @Test("the month menu, which reads pagerMonths, is told when the list of months changes")
    func pagerMonths_isObserved() async {
        let store = ProjectionTestStack.makeStores().data
        await confirmation { changed in
            withObservationTracking { _ = store.pagerMonths } onChange: { changed() }
            store.applyAllBudgets([TestDataFactory.createBudgetSparse(id: "b1", month: 1, year: 2026)])
        }
        ProjectionTestStack.resetEnvironment()
    }

    // MARK: - Free transactions

    @Test
    func project_freeTransactions_excludesAllocated() {
        let stack = ProjectionTestStack.makeStores()
        stack.data.appendBudgetLine(TestDataFactory.createBudgetLine(id: "line-1"))
        stack.data.appendTransaction(
            TestDataFactory.createTransaction(
                id: "allocated", budgetLineId: "line-1", name: "Allocated"
            )
        )
        stack.data.appendTransaction(
            TestDataFactory.createTransaction(
                id: "free", budgetLineId: nil, name: "Free"
            )
        )
        stack.data.appendTransaction(
            TestDataFactory.createTransaction(
                id: "free-checked", budgetLineId: nil, name: "Free checked", isChecked: true
            )
        )

        let state = BudgetDetailsProjector.project(
            dataStore: stack.data,
            filtersStore: stack.filters,
            syncStore: stack.sync
        )

        #expect(state.sections.flatMap(\.free).map(\.transaction.id) == ["free", "free-checked"])
        #expect(state.transactionsByLineId["line-1"]?.map(\.id) == ["allocated"])
    }
}
