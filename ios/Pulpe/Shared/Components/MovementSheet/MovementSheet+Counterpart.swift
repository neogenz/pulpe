import Foundation

extension MovementSheet {
    /// The « Versée sur / Dette remboursée / Tiré de » counterpart of a free movement (PUL-396):
    /// when the field applies, and which counterpart a change of nature or account keeps. A value
    /// type so the rule can be tested on its own.
    struct CounterpartRule {
        /// The stored movement being changed; `nil` on a creation.
        let editing: Transaction?
        /// A free movement that stays in this sheet (no prévision, no withdrawal hand-over).
        let showsAccountField: Bool

        /// Never on a goal withdrawal; on a Revenu only when editing one already linked.
        func applies(to kind: TransactionKind) -> Bool {
            guard showsAccountField, editing?.sourceSavingsGoalId == nil else { return false }
            return kind != .income || editing?.assetId != nil
        }

        func kept(
            _ assetId: String?,
            accounts: [Asset],
            from oldKind: TransactionKind,
            to newKind: TransactionKind,
            accountId: String?
        ) -> String? {
            if newKind == .income, editing?.assetId == nil { return nil }
            return AccountSides.keptCounterpart(
                accounts,
                from: (kind: oldKind, counterpartId: assetId),
                to: (kind: newKind, accountId: accountId),
                stored: editing.map {
                    StoredCounterpart(kind: $0.kind, accountId: $0.accountId, counterpartId: $0.assetId)
                }
            )
        }
    }
}
