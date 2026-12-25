import Foundation
import SwiftUI

/// Side-effects required by some coordinator actions — passed alongside the
/// action so the coordinator stays free of view-layer environment reads.
struct ToastContext {
    let toastManager: ToastManager
    let presentationCurrency: SupportedCurrency
    /// The eye is off: a toast names what was done, never an amount.
    let amountsHidden: Bool
}

/// Single dispatch surface for every BudgetDetails mutation. Views call
/// `coordinator.dispatch(.toggleLine(line))` instead of mutating stores
/// directly; the coordinator is the sole writer of every store.
enum BudgetDetailsAction {
    // Loading + navigation
    case loadDetails(force: Bool)
    case reloadCurrentBudget
    case prepareNavigation(to: String)

    // Filters
    case setCheckedFilter(CheckedFilterOption)
    case setTypeFilter(BudgetLineKindFilter)
    case setFilterRailHidden(Bool)

    // Toggles — carry `ToastContext` + `amountsHidden` so the coordinator
    // emits the "Pointé" toast internally on success. Views never inspect
    // the toggle's Bool return value.
    case toggleLine(BudgetLine, ToastContext, amountsHidden: Bool)
    case confirmCheckAll(line: BudgetLine, checkAll: Bool, ToastContext, amountsHidden: Bool)
    case toggleTransaction(Transaction)

    // Budget line mutations
    case addBudgetLine(BudgetLine)
    case updateBudgetLine(BudgetLine)
    case softDeleteBudgetLine(BudgetLine, ToastContext)
    case deleteBudgetLine(BudgetLine)
    case postponeBudgetLine(BudgetLine, ToastContext)
    /// Lisser une prévision existante (total préservé) — supprime la source +
    /// fan-out, puis reconcilie le budget courant (PUL-17 v1.1).
    case spreadBudgetLineFromExisting(lineId: String, periods: [SpreadFromExistingPeriod], ToastContext)
    /// Greffe le Revenu de "piocher dans son épargne" (PUL-292) dans le budget M
    /// ouvert + invalide les caches cross-mois (l'Épargne liée vit en M+1).
    case createSavingsWithdrawal(incomeLine: BudgetLine)
    /// Suppression groupée à choix explicite d'un couple "piocher dans son
    /// épargne" (PUL-292, CA9) — appel serveur direct + invalidation cross-mois.
    case deleteSavingsWithdrawal(line: BudgetLine, scope: SavingsWithdrawalDeleteScope, ToastContext)

    // Transaction mutations
    case addTransaction(Transaction)
    case addReconciliationAdjustment(Transaction)
    case softDeleteTransaction(Transaction, ToastContext)
    case deleteTransaction(Transaction)
    case postponeTransaction(Transaction, ToastContext)
    /// Lisser une transaction libre existante (total préservé) (PUL-17 v1.1).
    case spreadTransactionFromExisting(txId: String, periods: [SpreadFromExistingPeriod], ToastContext)

    // Month mutations
    /// Deletes the month the confirmation named (a future one, PUL-361), then hands control back
    /// through `onDeleted`. The id travels with the action: the open month may have changed
    /// between the impact read and the confirm.
    case deleteMonth(budgetId: String, confirmLinks: Bool, ToastContext, onDeleted: @MainActor () -> Void)

    // Side-effect: emit "Pointé" toast after a successful toggle
    case showCheckToastIfNeeded(BudgetLine, ToastContext, amountsHidden: Bool)

    // Reset alert state without performing a toggle
    case resetCheckAllState
}
