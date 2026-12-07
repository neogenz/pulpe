import Foundation

/// The effect of noting, editing or deleting a transfer between accounts (PUL-393).
///
/// MIROIR TS : `transferEffect` of `shared/src/calculators/movement-effect.ts`, and for the value
/// rules `shared/src/calculators/account-value.ts`. Toute modif ici se fait aussi là-bas, tests
/// inclus, même commit (voir `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
extension MovementEffect {
    /// A transfer as a form holds it, before or after the change.
    struct TransferItem: Equatable, Sendable {
        /// The stored transfer being edited or removed.
        var id: String?
        var amount: Decimal
        var fromAssetId: String?
        var toAssetId: String?
        var transferredAt: Date
        var isCreation: Bool
    }

    /// No figure for the disponible, and the accounts the transfer moves, in their own currency
    /// with no conversion and no floor. An account whose last entry already holds the transfer
    /// shows `before == after` and `includedIn`. `nil` when there is nothing to announce: an
    /// amount of 0 or less, or an edit that changes none of amount, accounts or instant.
    static func transfer(
        accounts: [Asset],
        rates: [SupportedCurrency: Decimal],
        baseCurrency: SupportedCurrency,
        before: TransferItem?,
        after: TransferItem?
    ) -> MovementEffect? {
        if let after {
            guard after.amount > 0 else { return nil }
        } else if before == nil {
            return nil
        }
        if let before, let after,
           before.amount == after.amount, before.fromAssetId == after.fromAssetId,
           before.toAssetId == after.toAssetId, before.transferredAt == after.transferredAt {
            return nil
        }

        let item = after ?? before
        let effects: [Account] = accounts.compactMap { account in
            let rate: Decimal? = account.currency == baseCurrency ? 1 : rates[account.currency]
            guard account.archivedAt == nil, rate != nil else { return nil }

            let since = account.latestRecordedAt
            let beforeCents = toCents(account.latestValue)
            let afterCents = beforeCents + transferredSince(account.id, after, since: since)
                - transferredSince(account.id, before, since: since)
            let isEnd = item.map { $0.fromAssetId == account.id || $0.toAssetId == account.id } ?? false
            let included = afterCents == beforeCents && isEnd
                && item.map { !transferCounts($0, accountId: account.id, since: since) } == true
            guard afterCents != beforeCents || included else { return nil }
            return Account(
                accountId: account.id,
                name: account.name,
                direction: account.direction,
                currency: account.currency,
                before: toUnits(beforeCents),
                after: toUnits(afterCents),
                includedIn: included ? account.latestRecordedAt : nil
            )
        }
        // Money's way: « De » then « Vers ».
        let order = [item?.fromAssetId, item?.toAssetId]
        func rank(_ effect: Account) -> Int {
            order.firstIndex { $0 == effect.accountId } ?? order.count
        }
        return MovementEffect(
            available: Available(before: 0, after: 0, delta: 0),
            accounts: effects.enumerated()
                .sorted { (rank($0.element), $0.offset) < (rank($1.element), $1.offset) }
                .map(\.element),
            onceChecked: false
        )
    }

    // MARK: - Value rules of a transfer (`account-value.ts`)

    /// −1 on its « De », +1 on its « Vers », 0 elsewhere.
    private static func transferSign(_ accountId: String, _ transfer: TransferItem) -> Int {
        if transfer.fromAssetId == accountId { return -1 }
        return transfer.toAssetId == accountId ? 1 : 0
    }

    /// Counts after an entry at `since`: strictly after it, or at it for the account a creation
    /// line opens, whose starting entry falls at the same instant.
    private static func transferCounts(_ transfer: TransferItem, accountId: String, since: Date) -> Bool {
        transfer.transferredAt > since
            || (transfer.transferredAt == since && transfer.isCreation && transfer.toAssetId == accountId)
    }

    /// Signed cents in the account's own currency of the transfer when it counts after `since`.
    private static func transferredSince(_ accountId: String, _ transfer: TransferItem?, since: Date) -> Int {
        guard let transfer, transferCounts(transfer, accountId: accountId, since: since) else { return 0 }
        return transferSign(accountId, transfer) * toCents(transfer.amount)
    }
}
