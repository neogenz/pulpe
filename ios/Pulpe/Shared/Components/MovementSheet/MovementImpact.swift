import Foundation

/// What a movement does to the disponible, judged by the same formula the budget uses:
/// `calculateAllMetrics` before and after the draft joins the ledger. No new rule.
struct MovementImpact: Equatable {
    enum Tone: Equatable { case neutral, over, ok }

    /// The movement being typed. `lineId == nil` is a movement no prévision covers.
    struct Draft: Equatable {
        let kind: TransactionKind
        let amount: Decimal
        let lineId: String?
        /// The « Compte » field; `nil` when the movement has none or follows its prévision's.
        var accountId: String?
        /// The « Versée sur / Dette remboursée / Tiré de » counterpart; `nil` on allocated movements.
        var assetId: String?
        var isChecked = false
    }

    let before: Decimal
    let after: Decimal
    /// What is left on the chosen prévision, before and after. `nil` without a prévision.
    let lineBefore: Decimal?
    let lineAfter: Decimal?
    /// The accounts that move, in their own currency: only with a separated account or a counterpart.
    var accounts: [MovementEffect.Account] = []
    /// The movement is not checked yet: its account lines read « Une fois pointée : ».
    var onceChecked = false
    /// The kind of the change: a Revenu reads « Une fois pointé : ».
    var afterKind: TransactionKind?

    /// « Une fois pointée : » over the account lines of a movement not checked yet.
    var pendingTitle: String? {
        guard onceChecked, !accounts.isEmpty else { return nil }
        return afterKind == .income ? AppLocale.string("Une fois pointé :") : AppLocale.string("Une fois pointée :")
    }

    var delta: Decimal { (after - before).rounded(2) }

    var tone: Tone {
        if delta == 0 { return .neutral }
        return delta < 0 ? .over : .ok
    }

    /// The block read in one line, for a list that announces what a choice does: the verdict, then
    /// each account that moves. « ton disponible baisse de 80 · Chantier Dupont : 20 000 → 19 920 ».
    /// `hidesAmounts` keeps the words and the account names, and says « Montant masqué » for the figure.
    func announcement(
        currency: SupportedCurrency, startsSentence: Bool = false, hidesAmounts: Bool = false
    ) -> String {
        var verdict = title(currency: currency)
        if hidesAmounts {
            verdict = verdict.replacingOccurrences(
                of: abs(delta).asAmount(for: currency), with: AppLocale.string("Montant masqué")
            )
        }
        let lowered = startsSentence ? verdict : verdict.prefix(1).lowercased() + verdict.dropFirst()
        var lines = accounts.map { account in
            if hidesAmounts { return account.name }
            let figures = [account.before, account.after].map {
                account.currency == currency ? $0.asAmount(for: currency) : $0.asCurrency(account.currency)
            }
            return (account.direction == .owe ? AppLocale.string("Reste dû sur \(account.name) :")
                : AppLocale.string("\(account.name) :")) + " " + figures.joined(separator: " → ")
        }
        guard !lines.isEmpty else { return lowered }
        if let pendingTitle { lines[0] = pendingTitle + " " + lines[0] }
        return ([lowered] + lines).joined(separator: " · ")
    }

    /// A prévision's caption (V2 prévision boards): the month whose disponible it shows, since
    /// money set aside is planned, not a verdict. Moved accounts keep the verdict that names them.
    func forecastTitle(month: Int?, currency: SupportedCurrency) -> String {
        guard accounts.isEmpty, let month else { return title(currency: currency) }
        return ReportWording.availableTitle(of: month)
    }

    /// The impact block's caption: « Ton disponible baisse de 80 ».
    func title(currency: SupportedCurrency) -> String {
        let step = abs(delta).asAmount(for: currency)
        return switch tone {
        case .neutral: AppLocale.string("Ton disponible ne bouge pas")
        case .over: AppLocale.string("Ton disponible baisse de \(step)")
        case .ok: AppLocale.string("Ton disponible monte de \(step)")
        }
    }

    /// Explicit « hors budget » note when a movement's primary account is separated (PUL-396).
    static func separatedAccountNote(
        accountName: String,
        kind: TransactionKind,
        language: SupportedLocale = AppLocale.current
    ) -> String {
        let locale = AppLocale.uiLocale(for: language)
        if kind == .income {
            return AppLocale.string(
                // swiftlint:disable:next line_length
                "\(accountName) est séparé de ton budget — ce mouvement reste hors budget. Pour mettre de l'argent de côté depuis ton budget, ajoute une épargne ou une dépense « Versée sur ».",
                locale: locale
            )
        }
        return AppLocale.string(
            "\(accountName) est séparé de ton budget — ce mouvement reste hors budget.",
            locale: locale
        )
    }

    /// What a movement typed in a form does, judged by the shared effect: `nil` when nothing is
    /// announced (no amount, or an edit that changes nothing the effect reads). `editing` is the
    /// stored movement being changed.
    static func compute(
        ledger: MonthLedger, editing: Transaction? = nil, draft: Draft, now: Date = Date()
    ) -> MovementImpact? {
        let after = MovementEffect.Item(
            type: .transaction, id: editing?.id, kind: draft.kind, amount: draft.amount,
            accountId: draft.accountId, assetId: draft.assetId, budgetLineId: draft.lineId,
            checkedAt: draft.isChecked ? (editing?.checkedAt ?? now) : nil
        )
        let drafted = ledger.storedTransactions.filter { $0.id != editing?.id } + [draftTransaction(draft, now: now)]
        let line = ledger.storedLines.first { $0.id == draft.lineId }
        return MovementImpact(
            effect: ledger.effect(before: editing.map(MovementEffect.Item.init), after: after, now: now),
            kind: draft.kind,
            lineBefore: line.map {
                BudgetFormulas.calculateConsumption(for: $0, transactions: ledger.storedTransactions).available
            },
            lineAfter: line.map { BudgetFormulas.calculateConsumption(for: $0, transactions: drafted).available }
        )
    }

    private static func draftTransaction(_ draft: Draft, now: Date) -> Transaction {
        Transaction(
            id: "draft", budgetId: "", budgetLineId: draft.lineId, name: "", amount: draft.amount,
            kind: draft.kind, transactionDate: now, category: nil, checkedAt: nil,
            createdAt: now, updatedAt: now
        )
    }
}

/// The month a prévision or a movement is judged against: the budget side, which the disponible
/// reads, and the sides apart (PUL-389), which only the effect of a change reads.
struct MonthLedger {
    let lines: [BudgetLine]
    let transactions: [Transaction]
    let rollover: Decimal
    var sides = LedgerSides()
}

extension MovementImpact {
    init(available: MovementEffect.Available, accounts: [MovementEffect.Account] = [], onceChecked: Bool = false) {
        self.init(
            before: available.before, after: available.after, lineBefore: nil, lineAfter: nil,
            accounts: accounts, onceChecked: onceChecked
        )
    }

    init?(
        effect: MovementEffect?, kind: TransactionKind? = nil, lineBefore: Decimal? = nil, lineAfter: Decimal? = nil
    ) {
        guard let effect else { return nil }
        self.init(
            before: effect.available.before, after: effect.available.after,
            lineBefore: lineBefore, lineAfter: lineAfter,
            accounts: effect.accounts, onceChecked: effect.onceChecked, afterKind: kind
        )
    }

    /// What a new prévision does to the disponible and to its account.
    static func forecast(
        ledger: MonthLedger, kind: TransactionKind, amount: Decimal, accountId: String? = nil,
        assetId: String? = nil, now: Date = Date()
    ) -> MovementImpact? {
        let draft = MovementEffect.Item(
            type: .budgetLine, id: nil, kind: kind, amount: amount, accountId: accountId, assetId: assetId,
            budgetLineId: nil, checkedAt: nil
        )
        return MovementImpact(effect: ledger.effect(before: nil, after: draft, now: now), kind: kind)
    }

    /// What changing one prévision or movement does, announced outside a form. Nothing moving
    /// still reads « Ton disponible ne bouge pas ».
    static func change(
        in ledger: MonthLedger, before: MovementEffect.Item?, after: MovementEffect.Item?, now: Date = Date()
    ) -> MovementImpact {
        MovementImpact(effect: ledger.effect(before: before, after: after, now: now), kind: after?.kind)
            ?? MovementImpact(
                available: MovementEffect.Available(before: ledger.available, after: ledger.available, delta: 0)
            )
    }
}

extension MovementImpact {
    /// What any change to the month does to the disponible: the month as it is, then as it
    /// would be. Confirmations (report, deletion, pointing) build the "after" month and ask.
    static func between(_ before: MonthLedger, _ after: MonthLedger) -> MovementImpact {
        MovementImpact(
            before: BudgetFormulas.calculateAllMetrics(
                budgetLines: before.lines, transactions: before.transactions, rollover: before.rollover
            ).remaining,
            after: BudgetFormulas.calculateAllMetrics(
                budgetLines: after.lines, transactions: after.transactions, rollover: after.rollover
            ).remaining,
            lineBefore: nil,
            lineAfter: nil
        )
    }
}

extension MonthLedger {
    /// The same month with one prévision planned at another amount (and kind): what an edit or
    /// a catch-up would make of it. Its movements stay where they are.
    func replacing(lineId: String, amount: Decimal, kind: TransactionKind? = nil) -> MonthLedger {
        MonthLedger(
            lines: lines.map { line in
                guard line.id == lineId else { return line }
                var planned = BudgetLine(
                    id: line.id,
                    budgetId: line.budgetId,
                    templateLineId: line.templateLineId,
                    savingsGoalId: line.savingsGoalId,
                    name: line.name,
                    amount: amount,
                    kind: kind ?? line.kind,
                    recurrence: line.recurrence,
                    isManuallyAdjusted: true,
                    checkedAt: line.checkedAt,
                    createdAt: line.createdAt,
                    updatedAt: line.updatedAt
                )
                planned.isRollover = line.isRollover
                return planned
            },
            transactions: transactions,
            rollover: rollover,
            sides: sides
        )
    }
}
