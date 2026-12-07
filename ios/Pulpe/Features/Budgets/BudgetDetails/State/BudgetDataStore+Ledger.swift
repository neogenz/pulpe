import Foundation

/// The month as the disponible reads it. A movement whose prévision is not in the month
/// (pending deletion in the undo window) counts as Hors prévision, as the server's
/// `ON DELETE SET NULL` makes it once the deletion commits. The stored rows keep their link,
/// so an undo or a failed commit puts the prévision back and its movements regroup under it.
extension BudgetDataStore {
    /// The budget side: what every total and list of the budget reads.
    var budgetLines: [BudgetLine] { month.budgetSide.budgetLines }
    var transactions: [Transaction] { month.budgetSide.transactions }
    /// Every prévision and movement, the separated accounts' included: lookups and rollbacks.
    var storedBudgetLines: [BudgetLine] { month.storedLines }
    var storedTransactions: [Transaction] { month.storedTransactions }
    /// One section per separated account with a movement, sorted by name.
    var separatedSections: [SeparatedAccountMovements] { month.sections }

    var ledgerTransactions: [Transaction] {
        Self.transactions(transactions, asLedgerOf: budgetLines)
    }

    /// What taking one prévision out of the month does to the disponible and to its account. Its
    /// movements stay, Hors prévision: the same reading the screen shows once a deletion is pending.
    /// `informing` adds the accounts and rates the account lines read (flag on).
    func impactOfRemoving(lineId: String, informing: (MonthLedger) -> MonthLedger = { $0 }) -> MovementImpact {
        let ledger = informing(MonthLedger(
            lines: budgetLines, transactions: ledgerTransactions, rollover: budget?.rollover.orZero ?? 0,
            sides: LedgerSides(sections: separatedSections)
        ))
        guard let line = ledger.storedLines.first(where: { $0.id == lineId }) else {
            return MovementImpact(available: MovementEffect.Available(
                before: ledger.available, after: ledger.available, delta: 0
            ))
        }
        return .change(in: ledger, before: MovementEffect.Item(line: line), after: nil)
    }

    private static func transactions(_ rows: [Transaction], asLedgerOf lines: [BudgetLine]) -> [Transaction] {
        let lineIds = Set(lines.map(\.id))
        return rows.map { tx in
            guard let lineId = tx.budgetLineId, !lineIds.contains(lineId) else { return tx }
            var orphan = tx
            orphan.budgetLineId = nil
            return orphan
        }
    }
}
