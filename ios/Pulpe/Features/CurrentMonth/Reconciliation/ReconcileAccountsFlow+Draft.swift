import Foundation

/// What outlives the sheet: the draft a lock reopens on, and the free rows remembered for next time.
extension ReconcileAccountsFlow {
    /// Everything typed so far, to reopen on after a lock rebuilt the screen.
    struct Draft: Equatable {
        let budgetId: String
        let accounts: [AccountReconciliation.Account]
        let assetIds: [AccountReconciliation.Account.ID: String]
        var chosenSeparatedIds: Set<String> = []
    }

    /// `nil` once finished: a completed reconciliation leaves nothing to reopen.
    var draft: Draft? {
        guard !isCompleted else { return nil }
        return Draft(
            budgetId: budgetId, accounts: accounts, assetIds: assetIds, chosenSeparatedIds: chosenSeparatedIds
        )
    }

    /// The free rows to remember for next time: names and sides.
    var freeAccountEntries: [ReconcileFreeAccountsStore.Entry] {
        accounts.filter { assetIds[$0.id] == nil }.compactMap {
            let name = String($0.label.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))
            return name.isEmpty ? nil : .init(name: name, isOwed: $0.isOwed)
        }
    }
}
