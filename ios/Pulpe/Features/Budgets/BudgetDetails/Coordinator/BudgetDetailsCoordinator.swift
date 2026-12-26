import Foundation
import SwiftUI

/// Orchestrates every mutation on the BudgetDetails screen. Owns the four
/// stores (data / filters / sync / mutation queue) and routes view-layer
/// actions to the right combination of optimistic local apply, server call,
/// and rollback.
///
/// Single mutation entrypoint: `dispatch(_:)`. Views never touch stores
/// directly — they read state and forward intents through the coordinator.
@Observable @MainActor
final class BudgetDetailsCoordinator {
    let dataStore: BudgetDataStore
    let filtersStore: FiltersStore
    let syncStore: SyncStateStore
    let mutationQueue: MutationQueue

    @ObservationIgnored let budgetService: any BudgetServicing
    @ObservationIgnored let budgetLineService: any BudgetLineServicing
    @ObservationIgnored let transactionService: any TransactionServicing
    /// True while a month deletion is on the wire, so a second confirm sends no second DELETE.
    @ObservationIgnored var isDeletingMonth = false

    init(
        budgetId: String,
        budgetService: any BudgetServicing = BudgetService.shared,
        budgetLineService: any BudgetLineServicing = BudgetLineService.shared,
        transactionService: any TransactionServicing = TransactionService.shared,
        cache: BudgetDetailCache = .shared,
        defaults: UserDefaults = .standard
    ) {
        self.dataStore = BudgetDataStore(budgetId: budgetId, cache: cache)
        self.filtersStore = FiltersStore(defaults: defaults)
        self.syncStore = SyncStateStore()
        self.mutationQueue = MutationQueue()
        self.budgetService = budgetService
        self.budgetLineService = budgetLineService
        self.transactionService = transactionService
    }

    // MARK: - Dispatch

    /// Single mutation entrypoint. Routes by action category.
    func dispatch(_ action: BudgetDetailsAction) async {
        if await dispatchLoadOrFilter(action) { return }
        if await dispatchToggle(action) { return }
        if await dispatchBudgetLineMutation(action) { return }
        if await dispatchTransactionMutation(action) { return }
        if await dispatchPostpone(action) { return }
        if await dispatchMonthDeletion(action) { return }
        await dispatchSideEffect(action)
    }

    private func dispatchLoadOrFilter(_ action: BudgetDetailsAction) async -> Bool {
        switch action {
        case .loadDetails(let force):
            await loadDetails(force: force)
        case .reloadCurrentBudget:
            await reloadCurrentBudget()
        case .prepareNavigation(let id):
            await commitPendingSoftDeletionsBeforeNavigation()
            dataStore.prepareNavigation(to: id)
        case .setCheckedFilter(let filter):
            filtersStore.setCheckedFilter(filter)
        case .setTypeFilter(let filter):
            filtersStore.setTypeFilter(filter)
        case .setFilterRailHidden(let hidden):
            filtersStore.setRailHidden(hidden)
        default:
            return false
        }
        return true
    }

    private func dispatchToggle(_ action: BudgetDetailsAction) async -> Bool {
        switch action {
        case .toggleLine(let line, let ctx, let amountsHidden):
            let succeeded = await toggleBudgetLine(line)
            if succeeded {
                showCheckToastIfNeeded(for: line, context: ctx, amountsHidden: amountsHidden)
            }
        case .confirmCheckAll(let line, let checkAll, let ctx, let amountsHidden):
            switch await confirmToggle(for: line, checkAll: checkAll) {
            case .lineNotToggled:
                break
            case .allChecked:
                showCheckToastIfNeeded(for: line, context: ctx, amountsHidden: amountsHidden)
            case .partialTransactionFailure:
                ctx.toastManager.show(
                    AppLocale.string("Certaines lignes n'ont pas pu être pointées — réessaie"),
                    type: .error
                )
            }
        case .toggleTransaction(let tx):
            await toggleTransaction(tx)
        default:
            return false
        }
        return true
    }

    private func dispatchBudgetLineMutation(_ action: BudgetDetailsAction) async -> Bool {
        switch action {
        case .addBudgetLine(let line):
            addBudgetLine(line)
        case .updateBudgetLine(let line):
            await updateBudgetLine(line)
        case .softDeleteBudgetLine(let line, let ctx):
            softDeleteBudgetLine(line, context: ctx)
        case .deleteBudgetLine(let line):
            await deleteBudgetLine(line)
        case .spreadBudgetLineFromExisting(let lineId, let periods, let ctx):
            await spreadBudgetLineFromExisting(lineId: lineId, periods: periods, context: ctx)
        case .createSavingsWithdrawal(let incomeLine):
            graftSavingsWithdrawal(incomeLine: incomeLine)
        case .deleteSavingsWithdrawal(let line, let scope, let ctx):
            await deleteSavingsWithdrawal(line: line, scope: scope, context: ctx)
        default:
            return false
        }
        return true
    }

    private func dispatchTransactionMutation(_ action: BudgetDetailsAction) async -> Bool {
        switch action {
        case .addTransaction(let tx):
            addTransaction(tx)
        case .addReconciliationAdjustment(let tx):
            await addReconciliationAdjustment(tx)
        case .softDeleteTransaction(let tx, let ctx):
            softDeleteTransaction(tx, context: ctx)
        case .deleteTransaction(let tx):
            await deleteTransaction(tx)
        case .spreadTransactionFromExisting(let txId, let periods, let ctx):
            await spreadTransactionFromExisting(txId: txId, periods: periods, context: ctx)
        default:
            return false
        }
        return true
    }

    // MARK: - Loading

    /// Full load: budget details + all-budgets list (initial load / pull-to-refresh).
    private func loadDetails(force: Bool = false) async {
        // If cache already pre-populated data, skip fetch (unless forced).
        if !force,
           dataStore.budget != nil,
           !dataStore.allBudgets.isEmpty,
           BudgetDetailCache.shared.get(budgetId: dataStore.budgetId) != nil {
            return
        }

        let showsSkeleton = dataStore.budget == nil
        syncStore.setLoading(true)
        syncStore.clearError()
        let loadStart = ContinuousClock.now
        defer { syncStore.setLoading(false) }

        let generation = dataStore.mutationGeneration
        do {
            async let detailsTask = budgetService.getBudgetWithDetails(id: dataStore.budgetId)
            async let budgetsTask = budgetService.getBudgetsSparse(fields: "month,year", limit: nil, year: nil)

            let (details, budgets) = try await (detailsTask, budgetsTask)

            if showsSkeleton {
                try await DesignTokens.Animation.ensureMinimumSkeletonTime(since: loadStart)
            }

            // Drop the snapshot if an optimistic mutation landed mid-fetch (PUL-257).
            // Strip rows pending soft-deletion — the server still has them (PUL-271).
            dataStore.applyDetails(filteringPendingSoftDeletions(from: details), ifGenerationMatches: generation)
            dataStore.applyAllBudgets(budgets)
        } catch where error.isCancellationOrURLCancellation {
            // Leaving the month cancels its request; URLSession reports that as a network
            // error, which would flash « Connexion impossible » over the next month's load.
        } catch {
            syncStore.setError(error)
        }
    }

    /// Light reload: only current budget details (after toggle/update/navigation).
    func reloadCurrentBudget() async {
        syncStore.setLoading(dataStore.budget == nil)
        syncStore.clearError()
        defer { syncStore.setLoading(false) }

        // Capture the generation BEFORE the fetch so an optimistic mutation
        // landing mid-flight drops the stale snapshot instead of reverting it
        // (PUL-257) — guards the detached reload fired after an edit save.
        let generation = dataStore.mutationGeneration
        do {
            let details = try await budgetService.getBudgetWithDetails(id: dataStore.budgetId)
            // Strip rows pending soft-deletion — the server still has them (PUL-271).
            dataStore.applyDetails(filteringPendingSoftDeletions(from: details), ifGenerationMatches: generation)
        } catch where error.isCancellationOrURLCancellation {
            // Leaving the month cancels its request; URLSession reports that as a network
            // error, which would flash « Connexion impossible » over the next month's load.
        } catch {
            syncStore.setError(error)
        }
    }

    // MARK: - Toggles

    /// Returns true iff the toggle proceeded (i.e. did NOT divert to the alert).
    @discardableResult
    func toggleBudgetLine(_ line: BudgetLine) async -> Bool {
        guard prepareToggleBudgetLine(line) else { return false }
        return await performToggleBudgetLine(line)
    }

    /// Returns false after presenting the linked-movements alert (never on an announced withdrawal).
    func prepareToggleBudgetLine(_ line: BudgetLine) -> Bool {
        guard !(line.isRollover ?? false) else { return false }
        guard !syncStore.isSyncing(lineId: line.id) else { return false }

        if !line.isChecked, !line.isPlannedSavingsWithdrawal,
           dataStore.storedTransactions.contains(where: {
                $0.budgetLineId == line.id && !$0.isChecked
           }) {
            syncStore.presentCheckAllAlert(for: line)
            return false
        }
        return true
    }

    /// Outcome of confirming a "check all" toggle — drives the success vs
    /// partial-failure toast.
    enum CheckAllConfirmation {
        case lineNotToggled
        case allChecked
        case partialTransactionFailure
    }

    /// Confirms toggle after user answers the alert.
    @discardableResult
    func confirmToggle(for line: BudgetLine, checkAll: Bool) async -> CheckAllConfirmation {
        defer { syncStore.resetCheckAllState() }

        guard await performToggleBudgetLine(line) else { return .lineNotToggled }
        guard checkAll else { return .allChecked }

        let hadFailure = await checkAllAllocatedTransactions(for: line.id)
        return hadFailure ? .partialTransactionFailure : .allChecked
    }

    private func performToggleBudgetLine(_ line: BudgetLine) async -> Bool {
        guard !syncStore.isSyncing(lineId: line.id) else { return false }
        ProductTips.checking.invalidate(reason: .actionPerformed)

        syncStore.markSyncing(lineId: line.id)
        defer { syncStore.clearSyncing(lineId: line.id) }

        let flip = dataStore.storedBudgetLines.first { $0.id == line.id }
            .map { (original: $0, written: line.toggled()) }
        if let flip {
            dataStore.updateBudgetLine(flip.written)
            dataStore.recomputeMetrics()
            dataStore.syncCache()
            dataStore.invalidateAdjacentCache()
        }

        do {
            _ = try await budgetLineService.toggleCheck(id: line.id)
            return true
        } catch {
            dataStore.setBudgetLines(dataStore.storedBudgetLines.undoing(flip))
            dataStore.recomputeMetrics()
            dataStore.syncCache()
            syncStore.setError(error)
            return false
        }
    }

    /// Toggle all unchecked transactions for a budget line in parallel.
    /// Returns `true` if at least one server call failed — the caller surfaces
    /// the error toast; this method only reconciles local state via reload.
    private func checkAllAllocatedTransactions(for budgetLineId: String) async -> Bool {
        let unchecked = dataStore.storedTransactions.filter {
            $0.budgetLineId == budgetLineId && !$0.isChecked
        }
        guard !unchecked.isEmpty else { return false }

        for tx in unchecked {
            syncStore.markSyncing(txId: tx.id)
        }
        for tx in unchecked {
            dataStore.updateTransaction(tx.toggled())
        }
        dataStore.recomputeMetrics()

        var hadFailure = false
        await withTaskGroup(of: (String, Bool).self) { group in
            for tx in unchecked {
                group.addTask { [transactionService] in
                    do {
                        _ = try await transactionService.toggleCheck(id: tx.id)
                        return (tx.id, true)
                    } catch {
                        return (tx.id, false)
                    }
                }
            }

            for await (_, success) in group where !success {
                hadFailure = true
            }
        }

        for tx in unchecked {
            syncStore.clearSyncing(txId: tx.id)
        }
        dataStore.syncCache()

        if hadFailure {
            await reloadCurrentBudget()
        }
        return hadFailure
    }

    private func toggleTransaction(_ transaction: Transaction) async {
        guard !syncStore.isSyncing(txId: transaction.id) else { return }
        ProductTips.checking.invalidate(reason: .actionPerformed)

        syncStore.markSyncing(txId: transaction.id)

        let flip = dataStore.storedTransactions.first { $0.id == transaction.id }
            .map { (original: $0, written: transaction.toggled()) }
        if let flip {
            dataStore.updateTransaction(flip.written)
            dataStore.recomputeMetrics()
            dataStore.syncCache()
            dataStore.invalidateAdjacentCache()
        }

        do {
            _ = try await transactionService.toggleCheck(id: transaction.id)
        } catch {
            dataStore.setTransactions(dataStore.storedTransactions.undoing(flip))
            dataStore.recomputeMetrics()
            dataStore.syncCache()
            syncStore.setError(error)
        }

        syncStore.clearSyncing(txId: transaction.id)
    }
}
