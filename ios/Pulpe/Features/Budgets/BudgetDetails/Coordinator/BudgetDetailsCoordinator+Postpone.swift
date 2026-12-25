import Foundation

/// Postpone (report to next month) extension — PUL-22. Moving an unchecked,
/// one-off line / a free transaction to next month's budget is a hard server
/// mutation with no undo (unlike soft-delete): the row leaves the current
/// month entirely. Mirrors the `deleteBudgetLine` / `deleteTransaction` shape
/// in `+Mutations.swift` — optimistic local remove → server call → rollback on
/// error — plus a success toast naming the target month.
extension BudgetDetailsCoordinator {
    /// Routes the two postpone actions. Lives here (not the main coordinator's
    /// `dispatch*` chain) so the postpone concern stays self-contained and the
    /// coordinator file stays under the 350-LOC feature ceiling.
    func dispatchPostpone(_ action: BudgetDetailsAction) async -> Bool {
        switch action {
        case .postponeBudgetLine(let line, let ctx):
            await postponeBudgetLine(line, context: ctx)
        case .postponeTransaction(let tx, let ctx):
            await postponeTransaction(tx, context: ctx)
        default:
            return false
        }
        return true
    }

    /// Returns `true` once the server move succeeds, `false` on rollback (the
    /// error toast is shown here). The detail pages rely on auto-pop + toast for
    /// feedback and discard the result; the Bool lets a future caller branch on
    /// the outcome.
    @discardableResult
    func postponeBudgetLine(_ line: BudgetLine, context: ToastContext) async -> Bool {
        // The view gates eligibility (unchecked, one-off, no allocated tx) and
        // CA5 (next-month budget exists). This guard only rejects the virtual
        // rollover line, which is never a real server entity.
        guard !(line.isRollover ?? false) else { return false }

        let originalLines = dataStore.storedBudgetLines
        let targetMonth = dataStore.nextMonthLabel
        dataStore.removeBudgetLine(id: line.id)
        dataStore.recomputeMetrics()
        dataStore.syncCache()
        // Next month gained the line; previous month is unaffected here but the
        // helper invalidates both adjacent entries so the target refetches.
        dataStore.invalidateAdjacentCache()

        do {
            _ = try await budgetLineService.postpone(id: line.id)
            // The next month, back on screen before this answer, reloaded without the row.
            dataStore.onMutation?()
            showPostponeToast(context: context, targetMonth: targetMonth)
            return true
        } catch {
            dataStore.setBudgetLines(originalLines)
            dataStore.recomputeMetrics()
            dataStore.syncCache()
            syncStore.setError(error)
            // `syncStore.error` only renders for terminal LOAD errors — surface
            // the rolled-back move with a toast, mirroring the spread path.
            context.toastManager.show(AppLocale.string("Le report n'a pas pu aboutir"), type: .error)
            return false
        }
    }

    /// Returns `true` once the server move succeeds, `false` on rollback. See
    /// `postponeBudgetLine` for the return-value rationale.
    @discardableResult
    func postponeTransaction(_ transaction: Transaction, context: ToastContext) async -> Bool {
        let originalTransactions = dataStore.storedTransactions
        let targetMonth = dataStore.nextMonthLabel
        dataStore.removeTransaction(id: transaction.id)
        dataStore.recomputeMetrics()
        dataStore.syncCache()
        dataStore.invalidateAdjacentCache()

        do {
            _ = try await transactionService.postpone(id: transaction.id)
            // The next month, back on screen before this answer, reloaded without the row.
            dataStore.onMutation?()
            showPostponeToast(context: context, targetMonth: targetMonth)
            return true
        } catch {
            dataStore.setTransactions(originalTransactions)
            dataStore.recomputeMetrics()
            dataStore.syncCache()
            syncStore.setError(error)
            // `syncStore.error` only renders for terminal LOAD errors — surface
            // the rolled-back move with a toast, mirroring the spread path.
            context.toastManager.show(AppLocale.string("Le report n'a pas pu aboutir"), type: .error)
            return false
        }
    }

    private func showPostponeToast(context: ToastContext, targetMonth: String?) {
        if let targetMonth {
            context.toastManager.show(AppLocale.string("Reporté en \(targetMonth)"))
        } else {
            context.toastManager.show(AppLocale.string("Reporté au mois suivant"))
        }
    }
}
