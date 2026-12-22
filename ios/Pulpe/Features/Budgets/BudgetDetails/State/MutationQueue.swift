import Foundation
import SwiftUI

/// LIFO queue of pending soft-deletions on the BudgetDetails screen — a single
/// stack shared by transactions and budget lines, undone latest-first.
///
/// Tightly coupled to the toast lifecycle: undo pops the top of the stack;
/// commit drains the whole stack. Toast copy assembly lives here because it
/// is a pure derivation of the queue contents (single vs plural, all-tx vs
/// all-line vs mixed, last-item label).
enum PendingBudgetDetailSoftDeletion {
    case transaction(Transaction)
    case budgetLine(BudgetLine)

    var name: String {
        switch self {
        case .transaction(let transaction): transaction.name
        case .budgetLine(let line): line.name
        }
    }
}

@Observable @MainActor
final class MutationQueue {
    private(set) var pendingSoftDeletions: [PendingBudgetDetailSoftDeletion] = []

    /// The disponible before the first pending deletion: the toast tells what the whole batch changed.
    private var remainingBefore: Decimal?

    var count: Int { pendingSoftDeletions.count }
    var isEmpty: Bool { pendingSoftDeletions.isEmpty }

    func push(_ pending: PendingBudgetDetailSoftDeletion, remainingBefore: Decimal) {
        if pendingSoftDeletions.isEmpty { self.remainingBefore = remainingBefore }
        pendingSoftDeletions.append(pending)
    }

    @discardableResult
    func popLast() -> PendingBudgetDetailSoftDeletion? {
        pendingSoftDeletions.popLast()
    }

    /// Returns the full pending list and clears the queue.
    func drainAll() -> [PendingBudgetDetailSoftDeletion] {
        let batch = pendingSoftDeletions
        pendingSoftDeletions = []
        return batch
    }

    // MARK: - Toast copy

    /// Builds the (title, detail) pair shown on the deletion toast based on
    /// the current queue contents. Returns ("", "") when the queue is empty.
    func deletionToastCopy(
        remaining: Decimal, presentationCurrency: SupportedCurrency, amountsHidden: Bool
    ) -> (title: String, detail: String) {
        let count = pendingSoftDeletions.count
        guard let last = pendingSoftDeletions.last else { return ("", "") }
        let title = count == 1
            ? Self.deletionToastSingleTitle(for: last)
            : Self.deletionToastPluralTitle(count: count, pendingSoftDeletions: pendingSoftDeletions)
        let detail = if amountsHidden {
            count > 1 ? AppLocale.string("Dernière : \(last.name)") : last.name
        } else {
            Self.deletionToastDetail(
                name: last.name, isLastOfSeveral: count > 1,
                before: remainingBefore ?? remaining, after: remaining, currency: presentationCurrency
            )
        }
        return (title: title, detail: detail)
    }

    /// « Courses · disponible inchangé »: what the deletion did, never the amount removed, whose minus
    /// sign read as a loss.
    static func deletionToastDetail(
        name: String, isLastOfSeveral: Bool, before: Decimal, after: Decimal, currency: SupportedCurrency
    ) -> String {
        guard before.rounded(2) != after.rounded(2) else {
            return isLastOfSeveral
                ? AppLocale.string("Dernière : \(name) · disponible inchangé")
                : AppLocale.string("\(name) · disponible inchangé")
        }
        let amount = after.asMinusSignedAmount(for: currency)
        return isLastOfSeveral
            ? AppLocale.string("Dernière : \(name) · disponible \(amount)")
            : AppLocale.string("\(name) · disponible \(amount)")
    }

    static func deletionToastSingleTitle(for last: PendingBudgetDetailSoftDeletion) -> String {
        switch last {
        case .transaction:
            AppLocale.string("Supprimé")
        case .budgetLine:
            AppLocale.string("Prévision supprimée")
        }
    }

    static func deletionToastPluralTitle(
        count: Int,
        pendingSoftDeletions: [PendingBudgetDetailSoftDeletion]
    ) -> String {
        let allTransactions = pendingSoftDeletions.allSatisfy {
            if case .transaction = $0 { return true }
            return false
        }
        let allBudgetLines = pendingSoftDeletions.allSatisfy {
            if case .budgetLine = $0 { return true }
            return false
        }
        if allTransactions {
            return AppLocale.string("\(count) mouvements supprimés")
        }
        if allBudgetLines {
            return AppLocale.string("\(count) prévisions supprimées")
        }
        return AppLocale.string("\(count) éléments supprimés")
    }
}
