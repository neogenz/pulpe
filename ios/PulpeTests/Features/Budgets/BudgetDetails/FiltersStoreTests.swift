import Foundation
@testable import Pulpe
import Testing

/// Clear both the legacy Bool key and the post-Wave-A String rawValue key so
/// filter state from one test cannot bleed into the next via UserDefaults.
private func clearFilterPrefs() {
    UserDefaults.standard.removeObject(forKey: "pulpe-budget-show-only-unchecked")
    UserDefaults.standard.removeObject(forKey: "pulpe-budget-checked-filter")
    UserDefaults.standard.removeObject(forKey: "pulpe-budget-line-type-filter")
}

@Suite(.serialized)
@MainActor
struct FiltersStoreTests {
    // MARK: - Default filter behavior

    @Test
    func defaultFilter_showsOnlyUncheckedItems() {
        clearFilterPrefs()
        let store = FiltersStore()
        defer { clearFilterPrefs() }

        #expect(store.isShowingOnlyUnchecked)
        #expect(store.checkedFilter == .unchecked)
    }

    // MARK: - Filter persistence

    @Test("A choice saved by a build that only knew the Bool key is restored")
    func legacyFilterPreference_restoredOnInit() {
        clearFilterPrefs()
        defer { clearFilterPrefs() }
        UserDefaults.standard.set(false, forKey: "pulpe-budget-show-only-unchecked")
        let store = FiltersStore()

        #expect(store.checkedFilter == .all)
        #expect(!store.isShowingOnlyUnchecked)
    }

    @Test
    func toggleFilter_switchesBetweenModes() {
        clearFilterPrefs()
        let store = FiltersStore()
        defer { clearFilterPrefs() }

        #expect(store.checkedFilter == .unchecked)

        store.setCheckedFilter(.all)
        #expect(store.checkedFilter == .all)
        #expect(!store.isShowingOnlyUnchecked)

        store.setCheckedFilter(.unchecked)
        #expect(store.checkedFilter == .unchecked)
        #expect(store.isShowingOnlyUnchecked)
    }

    // MARK: - Type filter persistence

    @Test
    func setTypeFilter_persistsAcrossInit() {
        clearFilterPrefs()
        defer { clearFilterPrefs() }

        let first = FiltersStore()
        first.setTypeFilter(.income)

        let recreated = FiltersStore()
        #expect(recreated.typeFilter == .income)
    }

    /// Regression test: a raw value beyond the legacy Bool key must survive a relaunch.
    /// The earlier persistence path collapsed every state onto `.unchecked` / `.all`.
    /// A retired "checked" value restores as `.all` (FiltersStoreRailTests).
    @Test
    func setCheckedFilter_persistsRawValue_acrossInit() {
        clearFilterPrefs()
        defer { clearFilterPrefs() }

        let first = FiltersStore()
        first.setCheckedFilter(.over)

        let recreated = FiltersStore()
        #expect(recreated.checkedFilter == .over)
    }
}

// MARK: - Pure derivations

@Suite(.serialized)
@MainActor
struct FiltersStorePureTests {
    // MARK: - Budget Line Filter Rules

    @Test
    func applyCheckedFilter_unchecked_excludesCheckedItems() {
        let unchecked = TestDataFactory.createBudgetLine(id: "1", kind: .income)
        let checked = TestDataFactory.createBudgetLine(id: "2", kind: .income, isChecked: true)

        let filtered = FiltersStore.applyCheckedFilter([unchecked, checked], filter: .unchecked)

        #expect(filtered.count == 1)
        #expect(filtered.first?.id == "1")
    }

    @Test
    func applyCheckedFilter_all_includesAllItems() {
        let unchecked = TestDataFactory.createBudgetLine(id: "1", kind: .income)
        let checked = TestDataFactory.createBudgetLine(id: "2", kind: .income, isChecked: true)

        let filtered = FiltersStore.applyCheckedFilter([unchecked, checked], filter: .all)

        #expect(filtered.count == 2)
    }

    @Test
    func applyCheckedFilter_emptyList_returnsEmptyList() {
        let filtered = FiltersStore.applyCheckedFilter([], filter: .unchecked)
        #expect(filtered.isEmpty)
    }

    // MARK: - Displayed sections

    @Test
    func displayedSections_typeFilterAll_returnsAllKindsInOrder() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "expense-1", kind: .expense),
            TestDataFactory.createBudgetLine(id: "income-1", kind: .income),
            TestDataFactory.createBudgetLine(id: "saving-1", kind: .saving),
        ]

        let sections = FiltersStore.displayedSections(
            for: lines,
            typeFilter: .all,
            checkedFilter: .all
        )

        #expect(sections.count == 3)
        #expect(sections.map(\.kind) == [.income, .saving, .expense])
    }

    @Test
    func displayedSections_typeFilterIncome_returnsOnlyIncome() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "income-1", kind: .income),
            TestDataFactory.createBudgetLine(id: "expense-1", kind: .expense),
            TestDataFactory.createBudgetLine(id: "saving-1", kind: .saving),
        ]

        let sections = FiltersStore.displayedSections(
            for: lines,
            typeFilter: .income,
            checkedFilter: .all
        )

        #expect(sections.count == 1)
        #expect(sections.first?.kind == .income)
        #expect(sections.first?.items.map(\.id) == ["income-1"])
    }

    @Test
    func displayedSections_emptyKind_isOmitted() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "income-1", kind: .income),
            TestDataFactory.createBudgetLine(id: "income-2", kind: .income),
        ]

        let sections = FiltersStore.displayedSections(
            for: lines,
            typeFilter: .all,
            checkedFilter: .all
        )

        #expect(sections.count == 1)
        #expect(sections.first?.kind == .income)
        #expect(sections.first?.items.count == 2)
    }

    // MARK: - checkedCounts

    @Test
    func checkedCounts_withTypeFilterAll_returnsTotals() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "i1", kind: .income),
            TestDataFactory.createBudgetLine(id: "i2", kind: .income),
            TestDataFactory.createBudgetLine(id: "i3", kind: .income, isChecked: true),
            TestDataFactory.createBudgetLine(id: "e1", kind: .expense),
            TestDataFactory.createBudgetLine(id: "e2", kind: .expense, isChecked: true),
            TestDataFactory.createBudgetLine(id: "e3", kind: .expense, isChecked: true),
        ]

        let counts = FiltersStore.checkedCounts(for: lines, typeFilter: .all)

        #expect(counts.unchecked == 3)
        #expect(counts.all == 6)
    }

    @Test
    func checkedCounts_withTypeFilterIncome_countsOnlyIncomeLines() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "i1", kind: .income),
            TestDataFactory.createBudgetLine(id: "i2", kind: .income),
            TestDataFactory.createBudgetLine(id: "i3", kind: .income, isChecked: true),
            TestDataFactory.createBudgetLine(id: "e1", kind: .expense),
            TestDataFactory.createBudgetLine(id: "e2", kind: .expense, isChecked: true),
        ]

        let counts = FiltersStore.checkedCounts(for: lines, typeFilter: .income)

        #expect(counts.unchecked == 2)
        #expect(counts.all == 3)
    }

    @Test
    func checkedCounts_zero_whenNoLinesMatchType() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "e1", kind: .expense),
            TestDataFactory.createBudgetLine(id: "e2", kind: .expense, isChecked: true),
        ]

        let counts = FiltersStore.checkedCounts(for: lines, typeFilter: .income)

        #expect(counts == .zero)
    }

    // MARK: - Free transactions

    @Test
    func applyCheckedFilter_unchecked_hidesCheckedFreeTransactions_andOverHidesThemAll() {
        let txs = [
            TestDataFactory.createTransaction(id: "tx-1", name: "Coop"),
            TestDataFactory.createTransaction(id: "tx-2", name: "Migros", isChecked: true),
        ]

        #expect(FiltersStore.applyCheckedFilter(txs, filter: .unchecked).map(\.id) == ["tx-1"])
        #expect(FiltersStore.applyCheckedFilter(txs, filter: .over).isEmpty)
    }
}
