import Foundation

/// A line whose « Compte » decides its side: a prévision or a template line.
protocol AccountSideLine {
    var id: String { get }
    var accountId: String? { get }
}

/// A movement whose side follows its « Compte », or its prévision's when attached to one.
protocol AccountSideMovement {
    var accountId: String? { get }
    var budgetLineId: String? { get }
}

extension BudgetLine: AccountSideLine {}
extension TemplateLine: AccountSideLine {}
extension Transaction: AccountSideMovement {}

enum AccountSide: Sendable {
    case budget
    case separated
}

/// The lists a form asks for.
enum AccountListRequest: Hashable, Sendable {
    /// `counterpartId` is a Revenu's frozen origin: when it is an `own`, no separated « Compte » is offered.
    /// `linkedId` is the « Versée sur » / « Tiré de » account of the form: never offered as « Compte ».
    case account(selectedId: String?, counterpartId: String? = nil, linkedId: String? = nil)
    case defaultAccount
    /// « Comparer avec mes comptes » (PUL-391): its balance lines and « Choisir ».
    case reconcile(currency: SupportedCurrency)
    /// The accounts « d'en face » of a movement (PUL-392); `accountId` is its « Compte », `nil` is « Aucun ».
    case counterpart(kind: TransactionKind, accountId: String?, selectedId: String?)
    /// « De » of a transfer: my own accounts, both sides.
    case transferFrom(selectedId: String?)
    /// « Vers »: my own accounts of the same currency as « De »; both sides when `allowCrossSide`
    /// is `true` (creation, PUL-396), same side otherwise (editing an existing `asset_transfer`).
    case transferTo(fromId: String?, selectedId: String?, allowCrossSide: Bool = false)
    /// « Cet argent est sur un de tes comptes ? » (CA13), on a new account.
    case creationSource(currency: SupportedCurrency, direction: AssetDirection, separated: Bool, value: Decimal)
    /// « Son argent est sur » (PUL-388): the budget's own accounts a separated account's money can be on.
    /// `accountId` is `nil` on a creation.
    case holdingAccount(accountId: String?, currency: SupportedCurrency, selectedId: String?)
}

enum CounterpartLabel: Sendable {
    case paidInto, repaid, drawnFrom
}

/// The counterpart stored with the movement being edited.
struct StoredCounterpart: Equatable, Sendable {
    let kind: TransactionKind
    let accountId: String?
    let counterpartId: String?
}

/// `own` and `owe` are the budget side; each group keeps the input order.
struct AccountChoices: Equatable, Sendable {
    let own: [Asset]
    let owe: [Asset]
    let separated: [Asset]
}

/// A side's movements, in their input order.
struct SideMovements<Line, Movement> {
    var budgetLines: [Line] = []
    var transactions: [Movement] = []
}

extension SideMovements: Equatable where Line: Equatable, Movement: Equatable {}

/// Which side of the month a movement is on, and which accounts a list offers (PUL-388). One rule
/// decides the side: the movement's « Compte ». A separated account puts it outside every budget
/// total; a real attached to a prévision follows its prévision's account; no account keeps it in
/// the budget.
///
/// MIROIR TS : `shared/src/calculators/account-sides.ts`. Toute modif ici se fait aussi là-bas,
/// tests inclus, même commit (voir `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
enum AccountSides {
    /// Every separated account, archived ones included: their movements stay apart.
    static func separatedAccountIds(_ accounts: [Asset]) -> Set<String> {
        Set(accounts.filter(\.separatedFromBudget).map(\.id))
    }

    /// Each line's « Compte » by line id, as `movementSide` reads it. A line without account is
    /// kept with a nil value: its reals stay in the budget.
    static func lineAccountIds(_ lines: [some AccountSideLine]) -> [String: String?] {
        lines.reduce(into: [:]) { ids, line in ids.updateValue(line.accountId, forKey: line.id) }
    }

    static func movementSide(
        accountId: String?,
        budgetLineId: String?,
        separatedIds: Set<String>,
        lineAccountIds: [String: String?]
    ) -> AccountSide {
        let sideAccountId = sideAccountId(
            accountId: accountId, budgetLineId: budgetLineId, lineAccountIds: lineAccountIds
        )
        guard let sideAccountId, separatedIds.contains(sideAccountId) else { return .budget }
        return .separated
    }

    /// The month split by side: the budget's movements, and one entry per separated account that
    /// has some, keyed by account id. Template lines split the same way, with no transactions.
    /// Without a separated account, the budget side is the input, in the same order.
    static func splitBySide<Line: AccountSideLine, Movement: AccountSideMovement>(
        budgetLines: [Line],
        transactions: [Movement],
        separatedIds: Set<String>
    ) -> (budget: SideMovements<Line, Movement>, separated: [String: SideMovements<Line, Movement>]) {
        let lineAccounts = lineAccountIds(budgetLines)
        var budget = SideMovements<Line, Movement>()
        var separated: [String: SideMovements<Line, Movement>] = [:]
        func separatedId(accountId: String?, budgetLineId: String?) -> String? {
            let id = sideAccountId(accountId: accountId, budgetLineId: budgetLineId, lineAccountIds: lineAccounts)
            return id.flatMap { separatedIds.contains($0) ? $0 : nil }
        }

        for line in budgetLines {
            if let id = separatedId(accountId: line.accountId, budgetLineId: nil) {
                separated[id, default: SideMovements()].budgetLines.append(line)
            } else {
                budget.budgetLines.append(line)
            }
        }
        for transaction in transactions {
            if let id = separatedId(accountId: transaction.accountId, budgetLineId: transaction.budgetLineId) {
                separated[id, default: SideMovements()].transactions.append(transaction)
            } else {
                budget.transactions.append(transaction)
            }
        }
        return (budget, separated)
    }

    /// What a list offers. « Compte »: the budget's own and owe accounts, then the separated ones;
    /// an archived account only when it is the stored choice, in its own group (CA18). « Compte
    /// par défaut »: the budget's accounts only, never a separated one (CA5). The comparison: its
    /// balance lines are the budget's active accounts in the budget currency, and « Choisir » the
    /// separated own ones, active, in that currency (PUL-391 CA1, CA7).
    static func accountChoices(_ accounts: [Asset], request: AccountListRequest) -> AccountChoices {
        var selectedId: String?
        var currency: SupportedCurrency?
        var linkedAccountId: String?
        var originIsOwn = false
        switch request {
        case let .account(id, counterpartId, linkedId):
            selectedId = id
            linkedAccountId = linkedId
            originIsOwn = accounts.contains { $0.id == counterpartId && $0.direction == .own }
        case .defaultAccount: break
        case let .reconcile(budgetCurrency): currency = budgetCurrency
        case let .counterpart(_, _, id): selectedId = id
        case let .transferFrom(id): selectedId = id
        case let .transferTo(_, id, _): selectedId = id
        case .creationSource, .holdingAccount: return creationChoices(accounts, request: request)
        }
        let offered = accounts.filter {
            ($0.archivedAt == nil || $0.id == selectedId) && (currency == nil || $0.currency == currency)
                && $0.id != linkedAccountId
        }
        if case let .counterpart(kind, accountId, selectedId) = request {
            return counterpartChoices(
                accounts, offered: offered, kind: kind, accountId: accountId, selectedId: selectedId
            )
        }
        if case .transferFrom = request { return ownChoices(offered) }
        if case let .transferTo(fromId, selectedId, allowCrossSide) = request {
            return transferToChoices(
                accounts, offered: offered, fromId: fromId, selectedId: selectedId, allowCrossSide: allowCrossSide
            )
        }
        let budgetSide = offered.filter { !$0.separatedFromBudget }
        let separated = offered.filter { $0.separatedFromBudget && (currency == nil || $0.direction == .own) }
        return AccountChoices(
            own: budgetSide.filter { $0.direction == .own },
            owe: budgetSide.filter { $0.direction == .owe },
            separated: request == .defaultAccount
                ? []
                : originIsOwn ? separated.filter { $0.id == selectedId } : separated
        )
    }

    /// The accounts « d'en face » of a movement. Épargne and Revenu: my own accounts, budget or
    /// separated, when the « Compte » is on the budget side. Dépense: my debts, and my separated own
    /// accounts when the « Compte » is on the budget side, never a budget own (that is a transfer).
    /// The chosen one stays, but never the movement's own « Compte »: both fields cannot name one account.
    private static func counterpartChoices(
        _ accounts: [Asset],
        offered: [Asset],
        kind: TransactionKind,
        accountId: String?,
        selectedId: String?
    ) -> AccountChoices {
        let accountOnBudgetSide = !accounts.contains { $0.id == accountId && $0.separatedFromBudget }
        let kept = offered.filter { account in
            if account.id == accountId { return false }
            if account.id == selectedId { return true }
            if account.direction == .owe { return kind == .expense }
            return accountOnBudgetSide && (kind != .expense || account.separatedFromBudget)
        }
        return AccountChoices(
            own: kept.filter { !$0.separatedFromBudget && $0.direction == .own },
            owe: kept.filter { !$0.separatedFromBudget && $0.direction == .owe },
            separated: kept.filter(\.separatedFromBudget)
        )
    }

    /// The field's name follows its list: a Dépense with no account to pay into repays a debt.
    static func counterpartLabel(kind: TransactionKind, choices: AccountChoices) -> CounterpartLabel {
        switch kind {
        case .income: .drawnFrom
        case .saving: .paidInto
        case .expense:
            (choices.own + choices.owe + choices.separated).contains { $0.direction == .own } ? .paidInto : .repaid
        }
    }

    /// The counterpart to keep after the nature or the « Compte » changed: the current one when the
    /// new list still offers it (never across a Revenu, whose origin is another thing), else the
    /// stored one when the form is back on its stored nature and « Compte », else none. A saved
    /// Revenu's origin is frozen: it survives being archived, but still follows the lists' rules.
    static func keptCounterpart(
        _ accounts: [Asset],
        from: (kind: TransactionKind, counterpartId: String?),
        to: (kind: TransactionKind, accountId: String?),
        stored: StoredCounterpart?
    ) -> String? {
        if from.kind == .income, to.kind == .income, stored?.kind == .income,
           let origin = from.counterpartId, origin == stored?.counterpartId,
           isAccountOffered(
               accounts.map { $0.id == origin ? unarchived($0) : $0 },
               request: .counterpart(kind: .income, accountId: to.accountId, selectedId: nil),
               accountId: origin
           ) {
            return origin
        }
        let sameFamily = from.kind == to.kind || (from.kind != .income && to.kind != .income)
        if let current = from.counterpartId, sameFamily,
           isAccountOffered(
               accounts, request: .counterpart(kind: to.kind, accountId: to.accountId, selectedId: nil),
               accountId: current
           ) {
            return current
        }
        guard let stored, stored.kind == to.kind, stored.accountId == to.accountId else { return nil }
        return stored.counterpartId
    }

    private static func unarchived(_ asset: Asset) -> Asset {
        Asset(
            id: asset.id, categoryId: asset.categoryId, name: asset.name, currency: asset.currency,
            direction: asset.direction, inPulpe: asset.inPulpe, archivedAt: nil,
            latestValue: asset.latestValue, recordedValue: asset.recordedValue,
            latestRecordedAt: asset.latestRecordedAt, convertedValue: asset.convertedValue,
            separatedFromBudget: asset.separatedFromBudget, holdingAccountId: asset.holdingAccountId
        )
    }

    static func isAccountOffered(_ accounts: [Asset], request: AccountListRequest, accountId: String) -> Bool {
        let choices = accountChoices(accounts, request: request)
        return (choices.own + choices.owe + choices.separated).contains { $0.id == accountId }
    }

    /// The account that decides the side: the prévision's for an attached real; its own once the
    /// prévision is gone (a removed prévision's reals carry its account, see `MonthMovements`).
    private static func sideAccountId(
        accountId: String?,
        budgetLineId: String?,
        lineAccountIds: [String: String?]
    ) -> String? {
        guard let budgetLineId, let lineAccountId = lineAccountIds[budgetLineId] else { return accountId }
        return lineAccountId
    }
}
