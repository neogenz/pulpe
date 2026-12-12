import Foundation

/// What a ledger knows besides the budget side (PUL-389): the separated accounts' rows, the accounts
/// the form can name and their rates. Empty accounts (flag off) announce no account line.
struct LedgerSides: Equatable {
    var lines: [BudgetLine] = []
    var transactions: [Transaction] = []
    /// The month's sections, joined with the separated accounts loaded once `knowing` ran.
    var separatedIds: Set<String> = []
    /// Account names by id, for the sections' titles.
    var accountNames: [String: String] = [:]
    var accounts: [Asset] = []
    var rates: [SupportedCurrency: Decimal] = [:]
    var baseCurrency: SupportedCurrency = .chf

    init() {}

    init(sections: [SeparatedAccountMovements]) {
        lines = sections.flatMap(\.budgetLines)
        transactions = sections.flatMap(\.transactions)
        separatedIds = Set(sections.map(\.accountId))
        accountNames = Dictionary(sections.map { ($0.accountId, $0.accountName) }) { first, _ in first }
    }

    /// With the accounts and rates a form reads; none with the flag off, the sections stay.
    func knowing(
        accounts: [Asset], rates: [SupportedCurrency: Decimal], baseCurrency: SupportedCurrency
    ) -> LedgerSides {
        var known = self
        known.accounts = accounts
        known.rates = rates
        known.baseCurrency = baseCurrency
        known.separatedIds.subtract(accounts.filter { !$0.separatedFromBudget }.map(\.id))
        known.separatedIds.formUnion(AccountSides.separatedAccountIds(accounts))
        for account in accounts where account.separatedFromBudget { known.accountNames[account.id] = account.name }
        return known
    }
}

extension MonthLedger {
    var storedLines: [BudgetLine] { lines + sides.lines }
    var storedTransactions: [Transaction] { transactions + sides.transactions }

    /// « Disponible à dépenser » of the budget side.
    var available: Decimal {
        BudgetFormulas.calculateAllMetrics(budgetLines: lines, transactions: transactions, rollover: rollover).remaining
    }

    /// The shared effect of replacing `before` by `after` (`nil`: a creation, a removal).
    func effect(before: MovementEffect.Item?, after: MovementEffect.Item?, now: Date = Date()) -> MovementEffect? {
        MovementEffect.compute(MovementEffect.Input(
            budgetLines: storedLines, transactions: storedTransactions, rollover: rollover,
            separatedIds: sides.separatedIds, accounts: sides.accounts, rates: sides.rates,
            baseCurrency: sides.baseCurrency, before: before, after: after, now: now
        ))
    }

    /// The separated account a prévision is filed under, by name; `nil` for a prévision of the budget.
    func separatedAccountName(of line: BudgetLine) -> String? {
        line.accountId.flatMap { sides.separatedIds.contains($0) ? sides.accountNames[$0] : nil }
    }
}

extension MovementEffect.Item {
    init(line: BudgetLine) {
        self.init(
            type: .budgetLine, id: line.id, kind: line.kind, amount: line.amount, accountId: line.accountId,
            assetId: line.assetId, budgetLineId: nil, checkedAt: line.checkedAt
        )
    }

    init(transaction: Transaction) {
        self.init(
            type: .transaction, id: transaction.id, kind: transaction.kind, amount: transaction.amount,
            accountId: transaction.accountId, assetId: transaction.assetId, budgetLineId: transaction.budgetLineId,
            checkedAt: transaction.checkedAt
        )
    }
}
