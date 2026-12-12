import Foundation

/// "Comparer avec mes comptes" (PUL-351): the user's bank balances held against the
/// checked balance of the loaded month. Pure and Foundation-only — the flow model
/// and the sheet read every rule from here. `parseAmount`, `totalCents(of:)`, `verdict`, `bankBreakdown`,
/// `gapMatchingAccounts`, `bankBalance`, `rankedPointingCandidates`, `gapClosedByChecks` and the screen
/// rules (`comparisonScreen`,
/// `isSalaryMaybeEarly`, `availableAfterNote`, `partlySpentBudgetLines`,
/// `matchedBreakdown`, `chosenUncheckedMovements`) are the Swift twin of `shared/src/calculators/account-reconciliation.ts`,
/// fixtures included (see `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
enum AccountReconciliation {
    /// A balance as typed. `blank` is a row nobody filled; `invalid` is never read as zero.
    enum Amount: Equatable, Sendable {
        case blank
        case invalid
        case valid(cents: Int)
    }

    /// One row of the accounts step. Lives only in the mounted flow: never persisted,
    /// never synced, never sent to analytics.
    struct Account: Identifiable, Equatable, Sendable {
        let id: UUID
        var label: String
        var amountText: String
        /// The « Je dois » side: the decimal pad has no minus key, so a balance that counts against the
        /// user (an overdraft, but also a credit card's spending to come) is said explicitly.
        var isOwed: Bool

        init(id: UUID = UUID(), label: String = "", amountText: String = "", isOwed: Bool = false) {
            self.id = id
            self.label = label
            self.amountText = amountText
            self.isOwed = isOwed
        }

        /// The switch only ever makes a balance negative: a pasted minus stays one.
        var amount: Amount {
            let parsed = AccountReconciliation.parseAmount(amountText)
            guard isOwed, case .valid(let cents) = parsed else { return parsed }
            return .valid(cents: -abs(cents))
        }
    }

    /// `nil` until at least one amount is filled and every filled amount reads: summing
    /// around a refused row would reconcile against a figure nobody typed.
    static func totalCents(of accounts: [Account]) -> Int? {
        var total = 0
        var hasAmount = false
        for account in accounts {
            switch account.amount {
            case .blank:
                continue
            case .invalid:
                return nil
            case .valid(let cents):
                total += cents
                hasAmount = true
            }
        }
        return hasAmount ? total : nil
    }

    /// What the gap becomes. Never a saving: the money came in or went out, it was not
    /// set aside.
    enum Verdict: Equatable, Sendable {
        case upToDate
        case adjustment(kind: TransactionKind, amount: Decimal)
    }

    /// Exact in base 10, so a cent total converts with no binary noise.
    static func amount(cents: Int) -> Decimal {
        Decimal(cents) / Decimal(centsPerUnit)
    }

    /// Strictly zero in cents is up to date — no tolerance threshold.
    static func verdict(totalCents: Int, realizedBalance: Decimal) -> Verdict {
        // Both settled in cents first: the balance is summed from decoded amounts and can carry binary noise.
        let gap = amount(cents: totalCents) - realizedBalance.rounded(maxCentDigits)
        if gap == 0 { return .upToDate }
        return gap > 0
            ? .adjustment(kind: .income, amount: gap)
            : .adjustment(kind: .expense, amount: -gap)
    }

    /// The one create call of the flow: a checked entry with no budget line, on the
    /// budget the home screen has loaded, dated now. `nil` when there is nothing to write. No `accountId`
    /// key: the server gives the gap the default account, or none (PUL-391 CA10).
    static func adjustmentPayload(
        budgetId: String,
        label: String,
        verdict: Verdict,
        now: Date
    ) -> TransactionCreate? {
        guard case .adjustment(let kind, let amount) = verdict else { return nil }
        return TransactionCreate(
            budgetId: budgetId,
            name: label.trimmingCharacters(in: .whitespacesAndNewlines),
            amount: amount,
            kind: kind,
            budgetLineId: nil,
            transactionDate: now,
            checkedAt: now,
            accountId: nil
        )
    }

    /// `adjustment_kind` of `account_reconciliation_completed` — mirrors the value space
    /// documented on `ANALYTICS_EVENTS` in `shared/src/feature-flags.ts`. Never an amount
    /// or a label.
    enum Completion: String, CaseIterable, Sendable {
        case income
        case expense
        case upToDate = "none"

        init(verdict: Verdict) {
            switch verdict {
            case .upToDate: self = .upToDate
            case .adjustment(let kind, _): self = kind == .income ? .income : .expense
            }
        }

        var analyticsProperties: [String: String] {
            ["adjustment_kind": rawValue]
        }
    }

    fileprivate static let maxPointingCandidates = 3

    /// Keeps the items that leave the gap nearer zero, even past it (4 600.00 for a 4 570.48 gap
    /// leaves 29.52), closest to settling first, at most three. A stable sort keeps the entries' order between equally close ones.
    fileprivate static func rankByRemainingGap<Item>(
        gap: Decimal, entries: [(Item, Decimal)]
    ) -> [(item: Item, remainingGap: Decimal)] {
        let kept = entries.compactMap { item, effect -> (item: Item, remainingGap: Decimal)? in
            let remainingGap = gap - effect
            guard remainingGap.absoluteValue < gap.absoluteValue else { return nil }
            return (item, remainingGap)
        }
        return kept.enumerated()
            .sorted {
                ($0.element.remainingGap.absoluteValue, $0.offset) < ($1.element.remainingGap.absoluteValue, $1.offset)
            }
            .prefix(maxPointingCandidates)
            .map(\.element)
    }

    private static let maxUnitDigits = 9
    fileprivate static let maxCentDigits = 2
    private static let centsPerUnit = 100

    /// Integer cents, read from the digits so a sum of accounts never drifts: an optional
    /// minus (an overdraft pasted from a banking app, typographic or not), at most nine
    /// digits of units and two of cents. `String.parsedAsAmount` drops the sign and reads
    /// "12." as 12 — right for a form amount, wrong for a balance held to the cent.
    static func parseAmount(_ text: String) -> Amount {
        let normalized = text
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "\u{2212}", with: "-")
        guard !normalized.isEmpty else { return .blank }

        let isNegative = normalized.hasPrefix("-")
        let unsigned = isNegative ? normalized.dropFirst() : Substring(normalized)
        let parts = unsigned.split(
            omittingEmptySubsequences: false,
            whereSeparator: { $0 == "." || $0 == "," }
        )
        guard parts.count <= 2,
              let units = parts.first,
              isDigits(units, count: 1...maxUnitDigits)
        else { return .invalid }

        let decimals = parts.count == 2 ? parts[1] : ""
        if parts.count == 2, !isDigits(decimals, count: 1...maxCentDigits) {
            return .invalid
        }

        let paddedDecimals = decimals.padding(toLength: maxCentDigits, withPad: "0", startingAt: 0)
        guard let unitValue = Int(units), let centValue = Int(paddedDecimals) else { return .invalid }
        let magnitude = unitValue * centsPerUnit + centValue
        return .valid(cents: isNegative ? -magnitude : magnitude)
    }

    /// ASCII digits only: `Character.isNumber` alone would accept "٣" or "½".
    private static func isDigits(_ text: Substring, count: ClosedRange<Int>) -> Bool {
        count.contains(text.count) && text.allSatisfy { $0.isASCII && $0.isNumber }
    }
}

// MARK: - Comparison across the month and the two before it

extension AccountReconciliation {
    enum PointingTarget: Equatable, Sendable {
        case transaction(String)
        case budgetLine(String)
    }

    /// Rounded to the cent, as the TypeScript twin reads it.
    private static func realizedBalance(lines: [BudgetLine], transactions: [Transaction]) -> Decimal {
        BudgetFormulas.calculateRealizedBalance(budgetLines: lines, transactions: transactions).rounded(maxCentDigits)
    }

    /// What pointing one item moves in the pointed balance, measured rather than read from its
    /// amount, against a balance before pointing computed once for a whole ranking.
    fileprivate static func effectAfterPointing(
        lines: [BudgetLine], transactions: [Transaction], balanceBefore: Decimal, target: PointingTarget
    ) -> Decimal {
        let after = realizedBalance(
            lines: lines.map { target == .budgetLine($0.id) ? $0.toggled() : $0 },
            transactions: transactions.map { target == .transaction($0.id) ? $0.toggled() : $0 }
        )
        return after - balanceBefore
    }

    enum PointingSource: Equatable, Sendable {
        case transaction
        case budgetLine
    }

    struct RankedPointingCandidate: Equatable, Sendable {
        let source: PointingSource
        let id: String
        let remainingGap: Decimal
    }

    /// The items not checked yet that most likely explain the gap: each one, checked alone, brings the
    /// checked balance nearer the accounts total. The effect is measured, not read
    /// from the amount: under a checked prévision an expense moves the balance by less, or not at all.
    /// Two sources of the month only: unchecked budget lines, then unchecked movements; closest to settling
    /// first, ties keep that source order, at most three. The budget side offers only the month; a chosen
    /// separated account's earlier unchecked movements may be passed in `separated` (PUL-388). With
    /// `separated` (PUL-391), Pulpe's side also holds the chosen accounts'
    /// values: an item's effect adds what checking it moves on them, and their own unchecked movements
    /// are offered after the budget's; a movement of an account not chosen never is. Twin of
    /// `rankedPointingCandidates`.
    static func rankedPointingCandidates(
        gap: Decimal, lines: [BudgetLine], transactions: [Transaction], separated: Separated? = nil
    ) -> [RankedPointingCandidate] {
        let gap = gap.rounded(maxCentDigits)
        guard gap != 0 else { return [] }
        let balanceBefore = realizedBalance(lines: lines, transactions: transactions)
        let chosen = separated.map { ChosenAccountsMoves($0, lines: lines, transactions: transactions) }
        // A planned savings withdrawal is realized by its real income: the API refuses to check it.
        let budgetEntries: [(RankedPointingCandidate, Decimal)] =
            lines.filter { !$0.isChecked && $0.sourceSavingsGoalId == nil }.map { line in
                (
                    RankedPointingCandidate(source: .budgetLine, id: line.id, remainingGap: 0),
                    effectAfterPointing(
                        lines: lines, transactions: transactions, balanceBefore: balanceBefore,
                        target: .budgetLine(line.id)
                    ) + (chosen?.lineMove(line) ?? 0)
                )
            }
            + transactions.filter { !$0.isChecked }.map { transaction in
                (
                    RankedPointingCandidate(source: .transaction, id: transaction.id, remainingGap: 0),
                    effectAfterPointing(
                        lines: lines, transactions: transactions, balanceBefore: balanceBefore,
                        target: .transaction(transaction.id)
                    ) + (chosen?.transactionMove(transaction) ?? 0)
                )
            }
        var separatedEntries: [(RankedPointingCandidate, Decimal)] = []
        if let separated, let chosen {
            let unchecked = chosenUncheckedMovements(separated)
            separatedEntries =
                unchecked.lines.filter { $0.sourceSavingsGoalId == nil }.map { line in
                    (RankedPointingCandidate(source: .budgetLine, id: line.id, remainingGap: 0), chosen.lineMove(line))
                }
                + unchecked.transactions.map { transaction in
                    (
                        RankedPointingCandidate(source: .transaction, id: transaction.id, remainingGap: 0),
                        chosen.transactionMove(transaction)
                    )
                }
        }
        return rankByRemainingGap(gap: gap, entries: budgetEntries + separatedEntries).map {
            RankedPointingCandidate(source: $0.item.source, id: $0.item.id, remainingGap: $0.remainingGap)
        }
    }

    /// In the budget currency.
    static let smallGapThreshold: Decimal = 10
    private static let salaryEarlyDays = 5

    /// Money that came in while the next pay day is close. A pay day of 1 is the calendar month.
    static func isSalaryMaybeEarly(gap: Decimal, payDayOfMonth: Int?, daysUntilNextPeriod: Int) -> Bool {
        gap > 0 && (payDayOfMonth.map { $0 != 1 } ?? false) && daysUntilNextPeriod <= salaryEarlyDays
    }

    enum Screen: Equatable, Sendable {
        case matched
        case suggestions
        case salaryEarly
        case smallGap
        case largeGap
        case moreOnAccounts
    }

    /// Which step-2 screen shows; first matching row wins (spec.md §4.3). While the person is on the
    /// list (`onList`), checks and unchecks never change the screen. Twin of `comparisonScreen`.
    static func comparisonScreen(
        gap: Decimal, candidateCount: Int, dismissed: Bool, salaryMaybeEarly: Bool, onList: Bool = false
    ) -> Screen {
        if onList { return .suggestions }
        if gap == 0 { return .matched }
        if candidateCount > 0, !dismissed { return .suggestions }
        if gap > 0, salaryMaybeEarly { return .salaryEarly }
        if gap.absoluteValue < smallGapThreshold { return .smallGap }
        return gap < 0 ? .largeGap : .moreOnAccounts
    }

    /// « … trouvés »: how much nearer zero the gap came since the first check; a check that widens
    /// it finds nothing. Twin of `gapClosedByChecks`.
    static func gapClosedByChecks(onAccounts: Decimal, comparedBefore: Decimal, compared: Decimal) -> Decimal {
        max(0, (onAccounts - comparedBefore).absoluteValue - (onAccounts - compared).absoluteValue)
    }

    /// « Disponible : avant → après ».
    struct AvailableNote: Equatable, Sendable {
        let before: Decimal
        let after: Decimal
    }

    static func availableAfterNote(available: Decimal, gap: Decimal) -> AvailableNote {
        AvailableNote(before: available, after: (available + gap).rounded(maxCentDigits))
    }

    struct PartlySpentBudgetLine: Equatable, Sendable {
        let id: String
        let spent: Decimal
        let left: Decimal
    }

    /// Checked expense lines whose allocated movements (checked or not, as the line's consumption counts
    /// them) are above 0 and below the line.
    static func partlySpentBudgetLines(lines: [BudgetLine], transactions: [Transaction]) -> [PartlySpentBudgetLine] {
        lines.filter { $0.kind == .expense && $0.isChecked }.compactMap { line in
            let spent = BudgetFormulas.calculateConsumption(for: line, transactions: transactions)
                .allocated.rounded(maxCentDigits)
            guard spent > 0, spent < line.amount else { return nil }
            return PartlySpentBudgetLine(id: line.id, spent: spent, left: (line.amount - spent).rounded(maxCentDigits))
        }
    }

    struct MatchedBreakdown: Equatable, Sendable {
        /// Below 0 is « Encore prévu », above 0 is « Encore à recevoir », 0 shows no line.
        let stillPlanned: Decimal
        let remaining: Decimal
    }

    static func matchedBreakdown(available: Decimal, compared: Decimal) -> MatchedBreakdown {
        MatchedBreakdown(stillPlanned: (available - compared).rounded(maxCentDigits), remaining: available)
    }
}

// MARK: - Separated accounts chosen in a comparison (PUL-391)

extension AccountReconciliation {
    /// « Dont {nom} »: one chosen separated account, at its current value, shown negated.
    struct SeparatedDeduction: Equatable, Sendable {
        let accountId: String
        let name: String
        let value: Decimal
    }

    struct BankBreakdown: Equatable, Sendable {
        /// « À la banque »: the typed total.
        let bank: Decimal
        /// One per chosen account, in the order given. Empty: the step stays as today.
        let deductions: [SeparatedDeduction]
        /// « Pour ton budget » = bank − Σ value.
        let forBudget: Decimal
        /// Pulpe's side against `bank`: realizedBalance + Σ value. Feeds « trouvés » and the progress bar.
        let compared: Decimal
        /// forBudget − realizedBalance = bank − compared.
        let gap: Decimal
    }

    /// The typed bank total minus the current value of each separated account whose money is on the
    /// compared bank account. An overdrawn one is subtracted at its negative value, so « Pour ton
    /// budget » goes up. Twin of `bankBreakdown`.
    static func bankBreakdown(totalCents: Int, realizedBalance: Decimal, chosen: [Asset]) -> BankBreakdown {
        let bank = amount(cents: totalCents)
        let realized = realizedBalance.rounded(maxCentDigits)
        let chosenTotal = chosen.reduce(Decimal(0)) { $0 + $1.latestValue.rounded(maxCentDigits) }
        let forBudget = bank - chosenTotal
        return BankBreakdown(
            bank: bank,
            deductions: chosen.map { SeparatedDeduction(accountId: $0.id, name: $0.name, value: $0.latestValue) },
            forBudget: forBudget,
            compared: realized + chosenTotal,
            gap: forBudget - realized
        )
    }

    /// The unchecked separated accounts worth exactly the gap, in cents; none when the gap is 0 (PUL-388):
    /// the bank balance probably still holds their money. Twin of `gapMatchingAccounts`.
    static func gapMatchingAccounts(gap: Decimal, offered: [Asset], chosenIds: [String]) -> [Asset] {
        let gap = gap.rounded(maxCentDigits)
        guard gap != 0 else { return [] }
        return offered.filter { !chosenIds.contains($0.id) && $0.latestValue.rounded(maxCentDigits) == gap }
    }

    /// What the bank shows for a budget account that holds separated money: its value plus theirs
    /// (PUL-388). Twin of `bankBalance`.
    static func bankBalance(of account: Asset, held: [Asset]) -> Decimal {
        held.reduce(account.latestValue.rounded(maxCentDigits)) { $0 + $1.latestValue.rounded(maxCentDigits) }
    }

    /// The chosen accounts of a comparison and the month's separated movements. Twin of
    /// `SeparatedCandidates`.
    struct Separated: Sendable {
        /// The chosen accounts, as `GET /v1/assets` sends them.
        let accounts: [Asset]
        /// Every separated movement of the month; the ranking keeps the chosen accounts' ones.
        let lines: [BudgetLine]
        let transactions: [Transaction]
        let baseCurrency: SupportedCurrency
        let now: Date

        fileprivate var chosenIds: Set<String> { Set(accounts.map(\.id)) }

        fileprivate var chosenMovements: (lines: [BudgetLine], transactions: [Transaction]) {
            let chosenIds = chosenIds
            let lineAccountIds = AccountSides.lineAccountIds(lines)
            let isChosen = { (accountId: String?, budgetLineId: String?) in
                AccountSides.movementSide(
                    accountId: accountId, budgetLineId: budgetLineId, separatedIds: chosenIds,
                    lineAccountIds: lineAccountIds
                ) == .separated
            }
            return (
                lines.filter { isChosen($0.accountId, nil) },
                transactions.filter { isChosen($0.accountId, $0.budgetLineId) }
            )
        }
    }

    /// The chosen accounts' budget lines and transactions of the month not checked yet, in their input
    /// order: what « autres à cocher » counts and looks up. A movement of an account not chosen is never
    /// in it. Twin of `chosenUncheckedMovements`.
    static func chosenUncheckedMovements(
        _ separated: Separated
    ) -> (lines: [BudgetLine], transactions: [Transaction]) {
        let chosen = separated.chosenMovements
        return (chosen.lines.filter { !$0.isChecked }, chosen.transactions.filter { !$0.isChecked })
    }

    /// The chosen accounts' movements of the month, kept in their input order, and what checking one
    /// item at `now` moves on the chosen accounts' values, read from `MovementEffect`: a budget
    /// movement moves them only through its account « d'en face ».
    fileprivate struct ChosenAccountsMoves {
        let lines: [BudgetLine]
        let transactions: [Transaction]
        private let separated: Separated
        private let chosenIds: Set<String>
        private let ledgerLines: [BudgetLine]
        private let ledgerTransactions: [Transaction]

        init(_ separated: Separated, lines budgetLines: [BudgetLine], transactions budgetTransactions: [Transaction]) {
            let chosenIds = separated.chosenIds
            (lines, transactions) = separated.chosenMovements
            self.separated = separated
            self.chosenIds = chosenIds
            ledgerLines = budgetLines + lines
            ledgerTransactions = budgetTransactions + transactions
        }

        func lineMove(_ line: BudgetLine) -> Decimal {
            move(MovementEffect.Item(
                type: .budgetLine, id: line.id, kind: line.kind, amount: line.amount,
                accountId: line.accountId, assetId: line.assetId
            ))
        }

        func transactionMove(_ transaction: Transaction) -> Decimal {
            // Without its prévision's account « d'en face », `MovementEffect` would not see it move.
            let assetId = transaction.budgetLineId.flatMap { id in ledgerLines.first { $0.id == id }?.assetId }
            return move(MovementEffect.Item(
                type: .transaction, id: transaction.id, kind: transaction.kind, amount: transaction.amount,
                accountId: transaction.accountId, assetId: assetId, budgetLineId: transaction.budgetLineId
            ))
        }

        private func move(_ item: MovementEffect.Item) -> Decimal {
            var checked = item
            checked.checkedAt = separated.now
            let effect = MovementEffect.compute(MovementEffect.Input(
                budgetLines: ledgerLines, transactions: ledgerTransactions, rollover: 0, separatedIds: chosenIds,
                accounts: separated.accounts, rates: [:], baseCurrency: separated.baseCurrency,
                before: item, after: checked, now: separated.now
            ))
            return effect?.accounts.reduce(Decimal(0)) { $0 + $1.after - $1.before } ?? 0
        }
    }
}
