import Foundation

/// The sections of the separated accounts (PUL-389). They sit after the budget's own sections and read
/// the same pointed filter; their totals read the whole section.
extension BudgetDetailsProjector {
    static func makeSeparatedSections(
        dataStore: BudgetDataStore,
        filtersStore: FiltersStore,
        syncStore: SyncStateStore,
        consumptionByLineId: [String: BudgetFormulas.Consumption]
    ) -> [BudgetDetailsScreenState.SeparatedSection] {
        dataStore.separatedSections.compactMap { account in
            let shownLines = filtersStore
                .displayedSections(for: account.budgetLines, consumptionByLineId: consumptionByLineId)
                .flatMap(\.items)
            let shownFree = FiltersStore.applyCheckedFilter(
                account.transactions.filter { $0.budgetLineId == nil }, filter: filtersStore.checkedFilter
            )
            guard !shownLines.isEmpty || !shownFree.isEmpty else { return nil }
            return BudgetDetailsScreenState.SeparatedSection(
                accountId: account.accountId,
                name: account.accountName,
                items: shownLines.map { line in
                    BudgetDetailsScreenState.LineItem(
                        line: line,
                        consumption: consumptionByLineId[line.id]
                            ?? BudgetFormulas.Consumption(allocated: 0, available: line.amount, percentage: 0),
                        isSyncing: syncStore.syncingBudgetLineIds.contains(line.id)
                    )
                },
                free: shownFree.map {
                    BudgetDetailsScreenState.FreeTransactionItem(
                        transaction: $0, isSyncing: syncStore.syncingTransactionIds.contains($0.id)
                    )
                },
                income: BudgetFormulas.calculateTotalIncome(
                    budgetLines: account.budgetLines, transactions: account.transactions
                ),
                expenses: BudgetFormulas.calculateTotalExpenses(
                    budgetLines: account.budgetLines, transactions: account.transactions
                )
            )
        }
    }
}
