import Foundation

// MARK: - Section + free-transaction builders

/// Pure section/free-item builders for `BudgetDetailsProjector.project(...)`.
/// Split out of the projector to keep every BudgetDetails file ≤350 LOC
/// (feature architecture rule #8). All filtering/mapping stays in the
/// projection layer — never in a view body.
extension BudgetDetailsProjector {
    static func makeSections(
        dataStore: BudgetDataStore,
        filtersStore: FiltersStore,
        syncStore: SyncStateStore,
        searchText: String,
        consumptionByLineId: [String: BudgetFormulas.Consumption],
        free: [BudgetDetailsScreenState.FreeTransactionItem] = []
    ) -> [BudgetDetailsScreenState.Section] {
        let syncing = syncStore.syncingBudgetLineIds
        var linesByKind: [TransactionKind: [BudgetLine]] = [:]
        let displayed = filtersStore.displayedSections(
            for: dataStore.budgetLines,
            consumptionByLineId: consumptionByLineId
        )
        for section in displayed {
            linesByKind[section.kind] = filtersStore.filteredLines(
                section.items,
                searchText: searchText,
                transactions: dataStore.transactions
            )
        }
        let freeByKind = Dictionary(grouping: free) { $0.transaction.kind }
        // The kind filter of the month menu hides an unplanned movement like a forecast.
        let kinds: [TransactionKind] = [.income, .saving, .expense].filter { filtersStore.typeFilter.allows($0) }
        // The report is a row of Revenus and the only way back to the month before: Revenus stays
        // when everything in it is pointed, the report alone (« Dépassées » shows no report).
        let keepsIncome = filtersStore.checkedFilter != .over
            && (dataStore.rolloverInfo?.amount.rounded(2) ?? 0) != 0
        return kinds.compactMap { kind in
            let items = (linesByKind[kind] ?? []).map { line in
                BudgetDetailsScreenState.LineItem(
                    line: line,
                    consumption: consumptionByLineId[line.id] ?? zeroConsumption(for: line),
                    isSyncing: syncing.contains(line.id)
                )
            }
            let kindFree = freeByKind[kind] ?? []
            guard !items.isEmpty || !kindFree.isEmpty || (kind == .income && keepsIncome) else { return nil }
            return BudgetDetailsScreenState.Section(
                kind: kind,
                items: items,
                free: kindFree,
                total: monthTotal(of: kind, in: dataStore.metrics)
            )
        }
    }

    /// The same figures as the gauge's legend, savings being counted inside `totalExpenses`.
    private static func monthTotal(of kind: TransactionKind, in metrics: BudgetFormulas.Metrics) -> Decimal {
        switch kind {
        case .income: metrics.totalIncome
        case .saving: metrics.totalSavings
        case .expense: metrics.totalExpenses - metrics.totalSavings
        }
    }

    /// The « À pointer » and « Tout » counts take the unplanned movements too: they are rows of the
    /// month like the forecasts, and a movement still to point is something left to do.
    static func addingFreeMovements(
        to counts: CheckedFilterCounts,
        dataStore: BudgetDataStore,
        typeFilter: BudgetLineKindFilter
    ) -> CheckedFilterCounts {
        let separatedFree = dataStore.separatedSections.flatMap(\.transactions).filter { $0.budgetLineId == nil }
        let free = (dataStore.freeTransactions + separatedFree).filter { typeFilter.allows($0.kind) }
        let unchecked = free.filter { $0.checkedAt == nil }.count
        return CheckedFilterCounts(
            unchecked: counts.unchecked + unchecked,
            all: counts.all + free.count,
            over: counts.over
        )
    }

    static func makeFreeItems(
        dataStore: BudgetDataStore,
        filtersStore: FiltersStore,
        syncStore: SyncStateStore,
        searchText: String
    ) -> [BudgetDetailsScreenState.FreeTransactionItem] {
        let syncing = syncStore.syncingTransactionIds
        return filtersStore.combinedFilteredFreeTransactions(
            dataStore.freeTransactions,
            searchText: searchText
        ).map { tx in
            BudgetDetailsScreenState.FreeTransactionItem(
                transaction: tx,
                isSyncing: syncing.contains(tx.id)
            )
        }
    }

    private static func zeroConsumption(
        for line: BudgetLine
    ) -> BudgetFormulas.Consumption {
        BudgetFormulas.Consumption(
            allocated: 0,
            available: line.amount,
            percentage: 0
        )
    }
}
