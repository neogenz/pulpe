import Foundation
import SwiftUI

/// Projects the four BudgetDetails stores into a pre-shaped
/// `BudgetDetailsScreenState` for the view layer to consume.
///
/// All `.filter` / `.sorted` / `.map` operations and every `BudgetFormulas.*`
/// call for this feature live in this file or in the State layer. Views read
/// `screenState.X` directly — no derivation runs in any view body.
///
/// Re-projection is driven by Swift Observation's `withObservationTracking`:
/// the projector touches every store property that influences screen state,
/// then re-arms tracking after each pass. A mutation on any tracked property
/// fires `onChange`, which schedules another `applyProjection()` call — once
/// per source change, not once per body re-eval.
@Observable @MainActor
final class BudgetDetailsProjector {
    private(set) var screenState: BudgetDetailsScreenState

    /// Mirrors `SyncStateStore.error`. Lives outside `BudgetDetailsScreenState`
    /// because `Error` is not `Equatable` (the DTO short-circuits on equality).
    private(set) var terminalError: Error?

    /// `@ObservationIgnored`: reads happen inside `withObservationTracking` —
    /// the projector must not observe its own store properties directly.
    @ObservationIgnored private let dataStore: BudgetDataStore
    @ObservationIgnored private let filtersStore: FiltersStore
    @ObservationIgnored private let syncStore: SyncStateStore

    /// Search text pushed in from the view; re-projects synchronously since
    /// search filtering bypasses Observation tracking.
    @ObservationIgnored private var searchText: String = ""

    init(
        dataStore: BudgetDataStore,
        filtersStore: FiltersStore,
        syncStore: SyncStateStore
    ) {
        self.dataStore = dataStore
        self.filtersStore = filtersStore
        self.syncStore = syncStore
        // Seed with empty so the property is non-optional; the first arm cycle
        // immediately overwrites it with the real projection.
        self.screenState = .empty
        self.terminalError = nil
        applyProjection()
    }

    /// Pushes new search text from the view and re-projects synchronously.
    /// Cheap on cached source state — the heavy index work lives in
    /// `project(...)` which is O(n+m) over `budgetLines × transactions`.
    func setSearchText(_ text: String) {
        guard text != searchText else { return }
        searchText = text
        applyProjection()
    }

    // MARK: - Observation arming + apply

    private func applyProjection() {
        let (next, latestError) = withObservationTracking { [dataStore, filtersStore, syncStore, searchText] in
            let state = BudgetDetailsProjector.project(
                dataStore: dataStore,
                filtersStore: filtersStore,
                syncStore: syncStore,
                searchText: searchText
            )
            return (state, syncStore.error)
        } onChange: { [weak self] in
            // Observation fires onChange off the calling actor; hop back to
            // MainActor before mutating @Observable state.
            Task { @MainActor [weak self] in
                self?.applyProjection()
            }
        }

        if next != screenState {
            screenState = next
        }
        // `Error` is not `Equatable`, so we publish the latest reference
        // unconditionally. Observation diffs the property on storage identity;
        // identical optional `nil → nil` transitions are inert.
        terminalError = latestError
    }

    // MARK: - Pure projection

    /// Pure derivation. All filtering, sorting, mapping and BudgetFormulas
    /// invocations for this feature live here or in the store layer.
    static func project(
        dataStore: BudgetDataStore,
        filtersStore: FiltersStore,
        syncStore: SyncStateStore,
        searchText: String
    ) -> BudgetDetailsScreenState {
        // Indexed over both sides: a separated prévision opens its detail page like any other.
        let consumptionByLineId = makeConsumptionIndex(
            budgetLines: dataStore.storedBudgetLines,
            transactions: dataStore.storedTransactions
        )
        let lineById = makeLineByIdIndex(budgetLines: dataStore.storedBudgetLines)
        let transactionsByLineId = makeTransactionsByLineIdIndex(
            transactions: dataStore.storedTransactions
        )
        let free = makeFreeItems(
            dataStore: dataStore,
            filtersStore: filtersStore,
            syncStore: syncStore,
            searchText: searchText
        )
        let sections = makeSections(
            dataStore: dataStore,
            filtersStore: filtersStore,
            syncStore: syncStore,
            searchText: searchText,
            consumptionByLineId: consumptionByLineId,
            free: free
        )
        let separated = makeSeparatedSections(
            dataStore: dataStore,
            filtersStore: filtersStore,
            syncStore: syncStore,
            searchText: searchText,
            consumptionByLineId: consumptionByLineId
        )
        return assembleScreenState(
            AssemblyContext(
                dataStore: dataStore,
                filtersStore: filtersStore,
                syncStore: syncStore,
                searchText: searchText,
                sections: sections,
                separated: separated,
                free: free,
                consumptionByLineId: consumptionByLineId,
                lineById: lineById,
                transactionsByLineId: transactionsByLineId
            )
        )
    }

    /// Bundle of inputs to `assembleScreenState`. Avoids a long parameter
    /// list (SwiftLint's `function_parameter_count` budget is 5).
    private struct AssemblyContext {
        let dataStore: BudgetDataStore
        let filtersStore: FiltersStore
        let syncStore: SyncStateStore
        let searchText: String
        let sections: [BudgetDetailsScreenState.Section]
        let separated: [BudgetDetailsScreenState.SeparatedSection]
        let free: [BudgetDetailsScreenState.FreeTransactionItem]
        let consumptionByLineId: [String: BudgetFormulas.Consumption]
        let lineById: [String: BudgetLine]
        let transactionsByLineId: [String: [Transaction]]
    }

    private static func content(budget: Budget?, error: Error?) -> BudgetDetailsScreenState.Content {
        if budget != nil { return .loaded }
        return error == nil ? .loading : .failed
    }

    private static func assembleScreenState(
        _ ctx: AssemblyContext
    ) -> BudgetDetailsScreenState {
        BudgetDetailsScreenState(
            budgetId: ctx.dataStore.budgetId,
            monthYear: ctx.dataStore.budget?.monthYear ?? "",
            content: content(budget: ctx.dataStore.budget, error: ctx.syncStore.error),
            hasAllBudgets: !ctx.dataStore.allBudgets.isEmpty,
            hero: makeHero(dataStore: ctx.dataStore, consumptionByLineId: ctx.consumptionByLineId),
            rollover: makeRollover(dataStore: ctx.dataStore),
            sections: ctx.sections,
            separated: ctx.separated,
            free: ctx.free,
            kindCounts: ctx.filtersStore.kindCounts(
                for: ctx.dataStore.budgetLines,
                consumptionByLineId: ctx.consumptionByLineId
            ),
            checkedCounts: addingFreeMovements(
                to: ctx.filtersStore.checkedCounts(
                    for: ctx.dataStore.storedBudgetLines,
                    consumptionByLineId: ctx.consumptionByLineId
                ),
                dataStore: ctx.dataStore,
                typeFilter: ctx.filtersStore.typeFilter
            ),
            canCatchUp: makeCanCatchUp(ctx),
            pagerMonths: makePagerMonths(from: ctx.dataStore.pagerMonths),
            typeFilter: ctx.filtersStore.typeFilter,
            checkedFilter: ctx.filtersStore.checkedFilter,
            isShowingOnlyUnchecked: ctx.filtersStore.isShowingOnlyUnchecked,
            canPostpone: ctx.dataStore.hasNextMonthBudget,
            nextMonthLabel: ctx.dataStore.nextMonthLabel,
            canShowEmptyChecked: makeCanShowEmptyChecked(ctx),
            canShowEmptyOver: makeCanShowEmptyOver(ctx),
            consumptionByLineId: ctx.consumptionByLineId,
            lineById: ctx.lineById,
            transactionsByLineId: ctx.transactionsByLineId,
            referencedTagIds: makeReferencedTagIds(
                budgetLines: ctx.dataStore.storedBudgetLines,
                transactions: ctx.dataStore.storedTransactions
            ),
            checkedTickHash: makeCheckedTickHash(
                budgetLines: ctx.dataStore.storedBudgetLines,
                transactions: ctx.dataStore.storedTransactions
            )
        )
    }

    private static func makeRollover(
        dataStore: BudgetDataStore
    ) -> BudgetDetailsScreenState.RolloverInfo? {
        guard let info = dataStore.rolloverInfo else { return nil }
        return BudgetDetailsScreenState.RolloverInfo(
            amount: info.amount,
            previousBudgetId: info.previousBudgetId,
            previousBudgetMonth: dataStore.previousBudgetMonth
        )
    }

    private static func makeCanShowEmptyChecked(_ ctx: AssemblyContext) -> Bool {
        ctx.searchText.isEmpty
            && ctx.filtersStore.isShowingOnlyUnchecked
            && ctx.sections.allSatisfy { $0.items.isEmpty && $0.free.isEmpty }
            && ctx.separated.isEmpty
            && ctx.free.isEmpty
            && (!ctx.dataStore.budgetLines.isEmpty || !ctx.dataStore.transactions.isEmpty)
    }

    private static func makeCanCatchUp(_ ctx: AssemblyContext) -> Bool {
        FiltersStore.checkedCounts(
            for: ctx.dataStore.budgetLines,
            typeFilter: ctx.filtersStore.typeFilter,
            consumptionByLineId: ctx.consumptionByLineId
        ).over > 0
    }

    /// Counts overruns across every kind: a type filter that hides the overrun dépenses
    /// must not read as nothing overrunning.
    private static func makeCanShowEmptyOver(_ ctx: AssemblyContext) -> Bool {
        ctx.searchText.isEmpty
            && ctx.filtersStore.checkedFilter == .over
            && !ctx.dataStore.budgetLines.isEmpty
            && FiltersStore.checkedCounts(
                for: ctx.dataStore.storedBudgetLines,
                typeFilter: .all,
                consumptionByLineId: ctx.consumptionByLineId
            ).over == 0
    }

    // MARK: - Index builders (private helpers)

    private static func makeConsumptionIndex(
        budgetLines: [BudgetLine],
        transactions: [Transaction]
    ) -> [String: BudgetFormulas.Consumption] {
        var index: [String: BudgetFormulas.Consumption] = [:]
        index.reserveCapacity(budgetLines.count)
        for line in budgetLines {
            index[line.id] = BudgetFormulas.calculateConsumption(
                for: line,
                transactions: transactions
            )
        }
        return index
    }

    private static func makeLineByIdIndex(
        budgetLines: [BudgetLine]
    ) -> [String: BudgetLine] {
        var index: [String: BudgetLine] = [:]
        index.reserveCapacity(budgetLines.count)
        for line in budgetLines {
            index[line.id] = line
        }
        return index
    }

    private static func makeTransactionsByLineIdIndex(
        transactions: [Transaction]
    ) -> [String: [Transaction]] {
        let allocated = transactions.filter { $0.budgetLineId != nil }
        let grouped = Dictionary(grouping: allocated) { tx -> String in
            // Forced unwrap is safe because the filter above rejected nils.
            // swiftlint:disable:next force_unwrapping
            tx.budgetLineId!
        }
        return grouped.mapValues { txs in
            txs.sorted { $0.transactionDate > $1.transactionDate }
        }
    }

    private static func makeReferencedTagIds(
        budgetLines: [BudgetLine],
        transactions: [Transaction]
    ) -> Set<String> {
        var ids: Set<String> = []
        for line in budgetLines {
            ids.formUnion(line.tagIds ?? [])
        }
        for transaction in transactions {
            ids.formUnion(transaction.tagIds ?? [])
        }
        return ids
    }

    private static func makePagerMonths(
        from sparse: [BudgetSparse]
    ) -> [BudgetDetailsScreenState.PagerMonth] {
        sparse.compactMap { item in
            guard let month = item.month, let year = item.year else { return nil }
            return BudgetDetailsScreenState.PagerMonth(
                id: item.id,
                month: month,
                year: year
            )
        }
    }

    /// Cheap hash of every `(id, isChecked)` pair, in source order — changes
    /// if-and-only-if a check flips, as long as source order is stable. The
    /// toggle path mutates in place (`BudgetDataStore.updateBudgetLine`) so it
    /// is; a wholesale reorder would also bump it, worst case one harmless
    /// extra `gentleSpring`. Drives the list `.animation(_:value:)`.
    private static func makeCheckedTickHash(
        budgetLines: [BudgetLine],
        transactions: [Transaction]
    ) -> Int {
        var hasher = Hasher()
        for line in budgetLines {
            hasher.combine(line.id)
            hasher.combine(line.isChecked)
        }
        for tx in transactions {
            hasher.combine(tx.id)
            hasher.combine(tx.isChecked)
        }
        return hasher.finalize()
    }
}
