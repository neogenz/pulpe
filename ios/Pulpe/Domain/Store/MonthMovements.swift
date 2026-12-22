import Foundation

/// A month's prévisions and movements as stored, both sides of the budget (PUL-389). Every
/// write finds its row here; every total and list of the budget reads `budgetSide`, and each
/// separated account reads its own section.
struct MonthMovements: Equatable {
    /// Every prévision of the month, the separated accounts' included.
    let storedLines: [BudgetLine]
    let storedTransactions: [Transaction]
    /// The separated accounts known to the month, by id: those the server sent a section for, and
    /// the separated accounts loaded in « Mon patrimoine ».
    let accountNames: [String: String]
    let budgetSide: SideMovements<BudgetLine, Transaction>
    /// One section per separated account that has a movement, sorted by name.
    let sections: [SeparatedAccountMovements]

    var separatedIds: Set<String> { Set(accountNames.keys) }

    /// Everything left to point: the budget side and the separated accounts, rollover excluded.
    var uncheckedCount: Int {
        budgetSide.transactions.count { !$0.isChecked }
            + budgetSide.budgetLines.count { !$0.isChecked && !($0.isRollover ?? false) }
            + separatedUncheckedCount
    }

    var separatedUncheckedCount: Int {
        separatedUncheckedMovementCount + sections.reduce(0) { sum, section in
            sum + section.budgetLines.count { !$0.isChecked && !($0.isRollover ?? false) }
        }
    }

    var separatedUncheckedMovementCount: Int {
        sections.reduce(0) { $0 + $1.transactions.count { !$0.isChecked } }
    }

    init(storedLines: [BudgetLine] = [], storedTransactions: [Transaction] = [], accountNames: [String: String] = [:]) {
        self.storedLines = storedLines
        self.storedTransactions = storedTransactions
        self.accountNames = accountNames
        let split = AccountSides.splitBySide(
            budgetLines: storedLines, transactions: storedTransactions, separatedIds: Set(accountNames.keys)
        )
        budgetSide = split.budget
        sections = split.separated.compactMap { id, side in
            accountNames[id].map {
                SeparatedAccountMovements(
                    accountId: id, accountName: $0, budgetLines: side.budgetLines, transactions: side.transactions
                )
            }
        }
        .sorted { $0.accountName.compare($1.accountName, locale: Locale(identifier: "fr")) == .orderedAscending }
    }

    /// What the server sent: the budget's rows and, apart, each separated account's. An account the
    /// server files on the budget side is no longer separated, whatever this device knew.
    init(
        budgetLines: [BudgetLine],
        transactions: [Transaction],
        separated: [SeparatedAccountMovements],
        knownAccounts: [String: String] = [:]
    ) {
        let inBudget = Set(budgetLines.compactMap(\.accountId) + transactions.compactMap(\.accountId))
        self.init(
            storedLines: budgetLines + separated.flatMap(\.budgetLines),
            storedTransactions: transactions + separated.flatMap(\.transactions),
            accountNames: knownAccounts.filter { !inBudget.contains($0.key) }
                .merging(separated.map { ($0.accountId, $0.accountName) }) { _, sent in sent }
        )
    }

    /// A real whose prévision leaves keeps its side, as the server's trigger does: it takes the
    /// prévision's account, so it stays on a separated account while an undo window is open.
    func replacing(lines: [BudgetLine]? = nil, transactions: [Transaction]? = nil) -> MonthMovements {
        let newLines = lines ?? storedLines
        let kept = Set(newLines.map(\.id))
        let removedAccounts = storedLines.reduce(into: [String: String]()) { ids, line in
            if !kept.contains(line.id), let accountId = line.accountId { ids[line.id] = accountId }
        }
        let newTransactions = (transactions ?? storedTransactions).map { transaction -> Transaction in
            guard transaction.accountId == nil, let id = transaction.budgetLineId, let accountId = removedAccounts[id]
            else { return transaction }
            var carried = transaction
            carried.accountId = accountId
            return carried
        }
        return MonthMovements(storedLines: newLines, storedTransactions: newTransactions, accountNames: accountNames)
    }

    /// Follows the accounts loaded in « Mon patrimoine »: a movement filed on a separated one leaves
    /// the budget before the next reload, and an account put back in the budget is forgotten.
    func knowing(_ assets: [Asset]) -> MonthMovements {
        let known = assets.filter(\.separatedFromBudget).map { ($0.id, $0.name) }
        let putBack = Set(assets.filter { !$0.separatedFromBudget }.map(\.id))
        let names = accountNames.filter { !putBack.contains($0.key) }.merging(known) { sent, _ in sent }
        guard names != accountNames else { return self }
        return MonthMovements(storedLines: storedLines, storedTransactions: storedTransactions, accountNames: names)
    }
}
