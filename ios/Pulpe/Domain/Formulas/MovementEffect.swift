import Foundation

/// The effect of a movement before it is saved (PUL-389): on « Disponible à dépenser », and on each
/// account it moves when it touches a separated account or carries an account « d'en face ». The
/// disponible comes from `BudgetFormulas` on the budget side of the month; an account's value from
/// the value rules at the bottom of this file.
///
/// MIROIR TS : `shared/src/calculators/movement-effect.ts`, and for the value rules
/// `shared/src/calculators/account-value.ts`. Toute modif ici se fait aussi là-bas, tests inclus,
/// même commit (voir `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
struct MovementEffect: Equatable, Sendable {
    /// A movement as a form holds it, before or after the change.
    struct Item: Equatable, Sendable {
        enum ItemType: Sendable {
            case budgetLine
            case transaction
        }

        var type: ItemType
        /// The stored row being edited or removed.
        var id: String?
        var kind: TransactionKind
        /// Base currency.
        var amount: Decimal
        var accountId: String?
        /// The account « d'en face » (« Versée sur », « Tiré de »).
        var assetId: String?
        /// A transaction attached to a prévision.
        var budgetLineId: String?
        var checkedAt: Date?
    }

    /// A template line as its form holds it.
    struct TemplateItem: Equatable, Sendable {
        var id: String?
        var kind: TransactionKind
        var amount: Decimal
        var accountId: String?
    }

    struct Input: Sendable {
        /// The month as stored, both sides merged.
        var budgetLines: [BudgetLine]
        var transactions: [Transaction]
        var rollover: Decimal
        /// The section accounts of the month joined with the separated accounts loaded, so a
        /// separated movement never counts even with the flag off.
        var separatedIds: Set<String>
        /// Empty with the flag off: no account line then.
        var accounts: [Asset]
        var rates: [SupportedCurrency: Decimal]
        var baseCurrency: SupportedCurrency
        /// `nil`: a creation.
        var before: Item?
        /// `nil`: a removal (delete, postpone).
        var after: Item?
        /// The instant an unchecked movement is evaluated as checked.
        var now: Date
    }

    struct Available: Equatable, Sendable {
        let before: Decimal
        let after: Decimal
        let delta: Decimal
    }

    /// One account that moves, in its own currency.
    struct Account: Equatable, Sendable {
        let accountId: String
        let name: String
        let direction: AssetDirection
        let currency: SupportedCurrency
        let before: Decimal
        let after: Decimal
        /// The entry that already holds the transfer: the line reads « déjà compris dans ta saisie du … ».
        var includedIn: Date?
    }

    /// « Disponible à dépenser », budget side only.
    let available: Available
    let accounts: [Account]
    /// The movement is not checked: its account lines read « Une fois pointée : ».
    let onceChecked: Bool
}

extension MovementEffect {
    private static let newItemId = "movement-effect:new"

    private struct Ledger {
        var budgetLines: [BudgetLine]
        var transactions: [Transaction]
    }

    /// `nil` when there is nothing to announce: an amount of 0 or less, or an edit that changes
    /// none of amount, kind, account, account « d'en face » or check.
    ///
    /// Account lines show only when the movement touches a separated account or carries an account
    /// « d'en face », and only for the accounts that move. Each starts from the account's value and
    /// adds what the change counts after its last entry, an unchecked movement counted as checked
    /// at `now`. A debt never goes below 0: a move the floor already absorbed is not recomputed, so
    /// removing it overstates the announced value. An archived account or one without a rate keeps
    /// its value and shows no line.
    static func compute(_ input: Input) -> MovementEffect? {
        let before = input.before
        let after = input.after
        if let after {
            guard after.amount > 0 else { return nil }
        } else if before == nil {
            return nil
        }
        if let before, let after, !changes(before, after) { return nil }

        // The disponible ignores checks, so the evaluated state serves both totals.
        let evaluated = after.map { item in
            var item = item
            item.checkedAt = item.checkedAt ?? input.now
            return item
        }
        let current = Ledger(budgetLines: input.budgetLines, transactions: input.transactions)
        let next = applied(current, before: before, after: evaluated)
        let availableBefore = budgetRemaining(current, input: input)
        let availableAfter = budgetRemaining(next, input: input)
        let showsAccounts = touches(before, current, input.separatedIds)
            || touches(evaluated, next, input.separatedIds)

        return MovementEffect(
            available: Available(
                before: availableBefore, after: availableAfter, delta: availableAfter - availableBefore
            ),
            accounts: showsAccounts
                ? accountEffects(input, current: current, next: next, item: evaluated ?? before)
                : [],
            onceChecked: after.map { $0.checkedAt == nil } ?? false
        )
    }

    /// The template's starting disponible, budget lines only; `nil` as in `compute`.
    static func templateLine(
        lines: [TemplateLine],
        separatedIds: Set<String>,
        before: TemplateItem?,
        after: TemplateItem?
    ) -> Available? {
        if let after {
            guard after.amount > 0 else { return nil }
        } else if before == nil {
            return nil
        }
        if let before, let after,
           before.kind == after.kind, before.amount == after.amount, before.accountId == after.accountId {
            return nil
        }

        let kept = lines.filter { $0.id != before?.id }
        let next = after.map { kept + [templateRow(id: before?.id ?? newItemId, item: $0)] } ?? kept
        let beforeValue = startingAvailable(lines, separatedIds: separatedIds)
        let afterValue = startingAvailable(next, separatedIds: separatedIds)
        return Available(before: beforeValue, after: afterValue, delta: afterValue - beforeValue)
    }

    private static func changes(_ before: Item, _ after: Item) -> Bool {
        before.amount != after.amount
            || before.kind != after.kind
            || before.accountId != after.accountId
            || before.assetId != after.assetId
            || (before.checkedAt == nil) != (after.checkedAt == nil)
    }

    /// The month once `before` is replaced by `after`. A removed prévision frees its reals with its
    /// account and counterpart, like the trigger `carry_account_to_freed_transactions`: a goal
    /// withdrawal never takes the counterpart.
    private static func applied(_ state: Ledger, before: Item?, after: Item?) -> Ledger {
        var next = state
        let storedId = before?.id
        if let before, let storedId {
            if before.type == .budgetLine {
                let stored = next.budgetLines.first { $0.id == storedId }
                next.budgetLines.removeAll { $0.id == storedId }
                if after?.type != .budgetLine {
                    next.transactions = next.transactions.map { transaction in
                        guard transaction.budgetLineId == storedId else { return transaction }
                        var freed = transaction
                        freed.budgetLineId = nil
                        freed.accountId = stored?.accountId
                        if transaction.sourceSavingsGoalId == nil {
                            freed.assetId = stored?.assetId
                        }
                        return freed
                    }
                }
            } else {
                next.transactions.removeAll { $0.id == storedId }
            }
        }
        guard let after else { return next }

        let id = after.id ?? storedId ?? newItemId
        switch after.type {
        case .budgetLine: next.budgetLines.append(lineRow(id: id, item: after))
        case .transaction: next.transactions.append(transactionRow(id: id, item: after))
        }
        return next
    }

    private static func budgetRemaining(_ state: Ledger, input: Input) -> Decimal {
        let budget = AccountSides.splitBySide(
            budgetLines: state.budgetLines, transactions: state.transactions, separatedIds: input.separatedIds
        ).budget
        return BudgetFormulas.calculateAllMetrics(
            budgetLines: budget.budgetLines, transactions: budget.transactions, rollover: input.rollover
        ).remaining
    }

    private static func startingAvailable(_ lines: [TemplateLine], separatedIds: Set<String>) -> Decimal {
        let budget = AccountSides.splitBySide(
            budgetLines: lines, transactions: [Transaction](), separatedIds: separatedIds
        ).budget
        return BudgetFormulas.calculateTemplateTotals(lines: budget.budgetLines).balance
    }

    private static func touches(_ item: Item?, _ state: Ledger, _ separatedIds: Set<String>) -> Bool {
        guard let item else { return false }
        if item.assetId != nil { return true }
        return AccountSides.movementSide(
            accountId: item.accountId,
            budgetLineId: item.type == .transaction ? item.budgetLineId : nil,
            separatedIds: separatedIds,
            lineAccountIds: AccountSides.lineAccountIds(state.budgetLines)
        ) == .separated
    }

    private static func accountEffects(_ input: Input, current: Ledger, next: Ledger, item: Item?) -> [Account] {
        let effects: [Account] = input.accounts.compactMap { account in
            let rate: Decimal? = account.currency == input.baseCurrency ? 1 : input.rates[account.currency]
            guard account.archivedAt == nil, let rate else { return nil }

            let since = account.latestRecordedAt
            let deltaCents = addedSince(account, next, since: since) - addedSince(account, current, since: since)
            let beforeCents = toCents(account.latestValue)
            let movedCents = beforeCents + roundedCents(Decimal(deltaCents) / rate)
            let afterCents = account.direction == .owe ? max(0, movedCents) : movedCents
            guard afterCents != beforeCents else { return nil }
            return Account(
                accountId: account.id,
                name: account.name,
                direction: account.direction,
                currency: account.currency,
                before: toUnits(beforeCents),
                after: toUnits(afterCents)
            )
        }
        // Money's way: a Revenu leaves its origin for its « Compte », the rest the other way.
        let ends = item?.kind == .income ? [item?.assetId, item?.accountId] : [item?.accountId, item?.assetId]
        func rank(_ effect: Account) -> Int {
            ends.firstIndex { $0 == effect.accountId } ?? ends.count
        }
        return effects.enumerated()
            .sorted { (rank($0.element), $0.offset) < (rank($1.element), $1.offset) }
            .map(\.element)
    }

    /// What the month's movements add to `account` after its last entry, signed, in base-currency
    /// cents: what each prévision counts now minus what it counted then, and each free movement
    /// checked after it.
    private static func addedSince(_ account: Asset, _ state: Ledger, since: Date) -> Int {
        var realsByLine: [String: [CheckedReal]] = [:]
        for transaction in state.transactions {
            guard let lineId = transaction.budgetLineId, let checkedAt = transaction.checkedAt else { continue }
            realsByLine[lineId, default: []].append(CheckedReal(amount: transaction.amount, checkedAt: checkedAt))
        }

        let linesCents = state.budgetLines.reduce(0) { sum, line in
            let sign = linkSign(account, kind: line.kind, accountId: line.accountId, assetId: line.assetId)
            guard sign != 0 else { return sum }
            let reals = realsByLine[line.id] ?? []
            let counted = countedCents(line, reals: reals, at: .distantFuture)
            return sum + sign * (counted - countedCents(line, reals: reals, at: since))
        }
        let freeCents = state.transactions.reduce(0) { sum, transaction in
            guard transaction.budgetLineId == nil, let checkedAt = transaction.checkedAt, checkedAt > since else {
                return sum
            }
            let sign = linkSign(
                account, kind: transaction.kind, accountId: transaction.accountId, assetId: transaction.assetId
            )
            return sum + sign * toCents(transaction.amount)
        }
        return linesCents + freeCents
    }

    // MARK: - Rows the formulas read; the fields no rule reads stay empty

    private static func lineRow(id: String, item: Item) -> BudgetLine {
        BudgetLine(
            id: id, budgetId: "", templateLineId: nil, savingsGoalId: nil, name: "", amount: item.amount,
            kind: item.kind, recurrence: .oneOff, isManuallyAdjusted: false, checkedAt: item.checkedAt,
            createdAt: .distantPast, updatedAt: .distantPast, assetId: item.assetId, accountId: item.accountId
        )
    }

    private static func transactionRow(id: String, item: Item) -> Transaction {
        Transaction(
            id: id, budgetId: "", budgetLineId: item.budgetLineId, name: "", amount: item.amount,
            kind: item.kind, transactionDate: .distantPast, category: nil, checkedAt: item.checkedAt,
            createdAt: .distantPast, updatedAt: .distantPast, accountId: item.accountId, assetId: item.assetId
        )
    }

    private static func templateRow(id: String, item: TemplateItem) -> TemplateLine {
        TemplateLine(
            id: id, templateId: "", name: "", amount: item.amount, kind: item.kind, recurrence: .oneOff,
            description: "", createdAt: .distantPast, updatedAt: .distantPast, accountId: item.accountId
        )
    }

    // MARK: - Value rules of an account (`account-value.ts`)

    /// A checked movement of a prévision: it counts through the prévision.
    private struct CheckedReal {
        let amount: Decimal
        let checkedAt: Date
    }

    /// How a checked movement moves the asset it is linked to by `assetId`: an Épargne or a
    /// Dépense paid into what I own adds to it, a Revenu drawn from it subtracts, a Dépense repays
    /// what I owe. Any other pairing (the database refuses to link them) moves nothing.
    private static func linkedAssetSign(_ direction: AssetDirection, _ kind: TransactionKind) -> Int {
        switch direction {
        case .own: kind == .income ? -1 : 1
        case .owe: kind == .expense ? -1 : 0
        }
    }

    /// How a checked movement moves its account (`accountId`): a Revenu raises what I own, a
    /// Dépense or an Épargne lowers it. A debt is the other way round.
    private static func accountSign(_ direction: AssetDirection, _ kind: TransactionKind) -> Int {
        let inflow = kind == .income ? 1 : -1
        return direction == .own ? inflow : -inflow
    }

    /// How a movement moves `asset`: by its account first, else by the asset it is linked to. 0
    /// when it is linked to neither.
    private static func linkSign(_ asset: Asset, kind: TransactionKind, accountId: String?, assetId: String?) -> Int {
        if accountId == asset.id { return accountSign(asset.direction, kind) }
        if assetId == asset.id { return linkedAssetSign(asset.direction, kind) }
        return 0
    }

    /// What a prévision counts at `instant`, in cents, by the rule of the checked balance: checked
    /// by then, the larger of its amount and its movements checked by then; otherwise those
    /// movements alone.
    private static func countedCents(_ line: BudgetLine, reals: [CheckedReal], at instant: Date) -> Int {
        let realsCents = reals.filter { $0.checkedAt <= instant }.reduce(0) { $0 + toCents($1.amount) }
        guard let checkedAt = line.checkedAt, checkedAt <= instant else { return realsCents }
        return max(toCents(line.amount), realsCents)
    }

    static func toCents(_ amount: Decimal) -> Int {
        roundedCents(amount * 100)
    }

    /// `Math.round` of the TypeScript twin: a half rounds up, so -0.5 gives 0 and not -1.
    private static func roundedCents(_ cents: Decimal) -> Int {
        NSDecimalNumber(decimal: (cents + 0.5).rounded(0, .down)).intValue
    }

    static func toUnits(_ cents: Int) -> Decimal {
        Decimal(cents) / 100
    }
}
