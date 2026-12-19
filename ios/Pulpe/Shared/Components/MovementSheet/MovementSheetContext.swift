import Foundation

/// Everything the movement sheet needs to know about the month it writes into. The hosts
/// (accueil, budget page, widget) own the stores; the sheet only reads this snapshot.
struct MovementSheetContext {
    /// The budget side of the month, with its separated sections beside it (PUL-389).
    var ledger: MonthLedger {
        MonthLedger(
            lines: budgetLines, transactions: transactions, rollover: rollover,
            sides: LedgerSides(sections: sections)
        )
    }

    /// Every prévision a movement can be attached to, the separated accounts' included (CA12).
    var allLines: [BudgetLine] { budgetLines + sections.flatMap(\.budgetLines) }
    var allTransactions: [Transaction] { transactions + sections.flatMap(\.transactions) }

    let budgetId: String
    let budgetLines: [BudgetLine]
    let transactions: [Transaction]
    let rollover: Decimal
    /// One per separated account that has a movement this month; empty before the details load.
    var sections: [SeparatedAccountMovements] = []
    /// The prévision the movement starts under ("Noter un montant" on a prévision).
    var preselectedLineId: String?
    /// The movement being edited: switches the sheet to its "Modifier" variant.
    var editing: Transaction?
    /// Which control opened the sheet, for `first_transaction_created` (PUL-306).
    var source: FirstTransactionTracker.Source = .addButton
}

/// The two ways a movement leaves the sheet besides saving, both owned by the host: the
/// sheet itself never talks to a feature's coordinator.
struct MovementSheetEditActions {
    /// Sends the PATCH and applies it locally. Throws so the sheet keeps its form on failure.
    /// `togglesCheck`: « Déjà sur mon compte » was flipped, which the PATCH cannot carry.
    let save: (String, TransactionUpdate, _ togglesCheck: Bool) async throws -> Void
    let delete: (Transaction) -> Void
    /// `nil` where spreading a free movement has no sheet to open.
    let spread: ((Transaction) -> Void)?
    /// « Reporter au mois suivant » (PUL-22). `nil` where next month has no budget yet.
    var postpone: MovementPostpone?
}

struct MovementPostpone {
    /// « décembre », for the confirmation title.
    let nextMonth: String?
    let perform: (Transaction) -> Void
}

extension MovementSheetContext {
    /// The accueil's month as the sheet reads it. Lines and movements stay empty when the store
    /// holds another month (the widget can open before the accueil has loaded).
    @MainActor
    init(
        store: CurrentMonthStore,
        budgetId: String,
        source: FirstTransactionTracker.Source,
        preselectedLineId: String? = nil,
        editing: Transaction? = nil
    ) {
        let isLoaded = store.budget?.id == budgetId
        self.init(
            budgetId: budgetId,
            budgetLines: isLoaded ? store.budgetLines : [],
            transactions: isLoaded ? store.transactions : [],
            rollover: isLoaded ? store.budget?.rollover.orZero ?? 0 : 0,
            sections: isLoaded ? store.separatedSections : [],
            preselectedLineId: preselectedLineId,
            editing: editing,
            source: source
        )
    }
}
