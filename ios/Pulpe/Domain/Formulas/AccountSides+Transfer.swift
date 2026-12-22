import Foundation

/// The sentence under « Vers » (CA4 to CA7).
enum TransferToHint: Equatable, Sendable {
    case noOtherInCurrency(SupportedCurrency)
    case separatedNotOffered
    case budgetNotOffered
}

/// The lists and choices of a transfer between accounts (PUL-393, PUL-396).
///
/// MIROIR TS : `shared/src/calculators/account-sides.ts`. Toute modif ici se fait aussi là-bas,
/// tests inclus, même commit (voir `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
extension AccountSides {
    /// True when « De » and « Vers » sit on opposite sides (budget ↔ separated, PUL-396).
    static func isCrossSideTransfer(_ accounts: [Asset], fromId: String?, toId: String?) -> Bool {
        guard let fromId, let toId, fromId != toId,
              let from = accounts.first(where: { $0.id == fromId }),
              let to = accounts.first(where: { $0.id == toId })
        else { return false }
        return from.separatedFromBudget != to.separatedFromBudget
    }

    /// « Noter un virement » on this account (CA1, CA5, CA7): an active own with another active own
    /// in its currency, any side.
    static func offersTransfer(_ accounts: [Asset], accountId: String) -> Bool {
        let active = accounts.filter { $0.archivedAt == nil && $0.direction == .own }
        guard let account = active.first(where: { $0.id == accountId }) else { return false }
        return active.contains { $0.id != accountId && $0.currency == account.currency }
    }

    /// The sentence under « Vers » (CA4 to CA7), `nil` without one.
    static func transferToHint(_ accounts: [Asset], fromId: String?, allowCrossSide: Bool = false) -> TransferToHint? {
        guard let from = accounts.first(where: { $0.id == fromId }) else { return nil }
        let others = accounts.filter {
            $0.id != from.id && $0.archivedAt == nil && $0.direction == .own && $0.currency == from.currency
        }
        if others.isEmpty { return .noOtherInCurrency(from.currency) }
        if allowCrossSide { return nil }
        guard others.contains(where: { $0.separatedFromBudget != from.separatedFromBudget }) else { return nil }
        return from.separatedFromBudget ? .budgetNotOffered : .separatedNotOffered
    }

    /// French writes « d' » rather than « de » before this name, accented or not: « Virement d'Épargne »,
    /// but « Virement de Yuh ».
    static func nameStartsWithVowel(_ name: String) -> Bool {
        guard let first = name.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil).first
        else { return false }
        return "aeiouœæ".contains(first)
    }

    // swiftlint:disable function_parameter_count
    /// « Vers » after « De » changed: « De » picked as « Vers » swaps them (CA4), else the current
    /// « Vers » while the new list offers it (the stored one only while « De » is the stored
    /// « De »), else the only account offered (CA2).
    static func keptTransferTo(
        _ accounts: [Asset],
        fromId: String?,
        toId: String?,
        previousFromId: String?,
        storedFromId: String?,
        storedToId: String?,
        allowCrossSide: Bool = false
    ) -> String? {
        let request = AccountListRequest.transferTo(
            fromId: fromId, selectedId: fromId == storedFromId ? storedToId : nil, allowCrossSide: allowCrossSide
        )
        if let fromId, fromId == toId {
            guard let previousFromId, isAccountOffered(accounts, request: request, accountId: previousFromId) else {
                return nil
            }
            return previousFromId
        }
        if let toId, isAccountOffered(accounts, request: request, accountId: toId) { return toId }
        let choices = accountChoices(accounts, request: request)
        let only = choices.own + choices.owe + choices.separated
        return only.count == 1 ? only[0].id : nil
    }
    // swiftlint:enable function_parameter_count

    static func ownChoices(_ accounts: [Asset]) -> AccountChoices {
        let own = accounts.filter { $0.direction == .own }
        return AccountChoices(
            own: own.filter { !$0.separatedFromBudget }, owe: [], separated: own.filter(\.separatedFromBudget)
        )
    }

    /// The chosen one stays unless it crosses the currency or is « De » itself.
    static func transferToChoices(
        _ accounts: [Asset],
        offered: [Asset],
        fromId: String?,
        selectedId: String?,
        allowCrossSide: Bool = false
    ) -> AccountChoices {
        guard let from = accounts.first(where: { $0.id == fromId }) else {
            return AccountChoices(own: [], owe: [], separated: [])
        }
        return ownChoices(offered.filter {
            $0.id != from.id && $0.currency == from.currency
                && (allowCrossSide || $0.id == selectedId || $0.separatedFromBudget == from.separatedFromBudget)
        })
    }

    static func creationSourceChoices(
        _ accounts: [Asset],
        currency: SupportedCurrency,
        direction: AssetDirection,
        separated: Bool,
        value: Decimal
    ) -> AccountChoices {
        let funded = direction == .own && separated && value > 0
        return AccountChoices(
            own: funded
                ? accounts.filter {
                    $0.archivedAt == nil && $0.direction == .own && !$0.separatedFromBudget
                        && $0.currency == currency
                }
                : [],
            owe: [],
            separated: []
        )
    }

    /// « Cet argent compte-t-il déjà dans ton budget ? » shows only for a funded account in the budget's
    /// currency: a Dépense of the budget has no rate.
    static func offersBudgetFunding(
        fundedFromAssetId: String?, currency: SupportedCurrency, baseCurrency: SupportedCurrency
    ) -> Bool {
        fundedFromAssetId != nil && currency == baseCurrency
    }

    /// The two lists of an account's creation form.
    static func creationChoices(_ accounts: [Asset], request: AccountListRequest) -> AccountChoices {
        switch request {
        case let .creationSource(currency, direction, separated, value):
            creationSourceChoices(
                accounts, currency: currency, direction: direction, separated: separated, value: value
            )
        case let .holdingAccount(accountId, currency, selectedId):
            holdingAccountChoices(accounts, accountId: accountId, currency: currency, selectedId: selectedId)
        default:
            AccountChoices(own: [], owe: [], separated: [])
        }
    }

    static func holdingAccountChoices(
        _ accounts: [Asset],
        accountId: String?,
        currency: SupportedCurrency,
        selectedId: String?
    ) -> AccountChoices {
        AccountChoices(
            own: accounts.filter {
                $0.direction == .own && !$0.separatedFromBudget && $0.currency == currency
                    && $0.id != accountId && ($0.archivedAt == nil || $0.id == selectedId)
            },
            owe: [],
            separated: []
        )
    }

    /// The active separated own accounts whose money is on one of `holdingIds`, input order kept.
    static func accountsHeldOn(_ accounts: [Asset], holdingIds: [String]) -> [Asset] {
        accounts.filter { account in
            guard account.direction == .own, account.separatedFromBudget, account.archivedAt == nil,
                  let holdingId = account.holdingAccountId
            else { return false }
            return holdingIds.contains(holdingId)
        }
    }
}
