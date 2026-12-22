import Foundation

/// Step 2 read from the numbers as they stand: the compared figure, the gap, the suggestions and
/// the screen, recomputed on every render from the month the sheet was opened on.
extension ReconcileAccountsFlow {
    /// One row of the suggestions: an unchecked item of this month.
    struct Suggestion: Identifiable, Equatable {
        enum Target: Equatable {
            case transaction(Transaction)
            case budgetLine(BudgetLine)
        }

        /// The second line: « Prévue ce mois » or the date; nothing for a prévision of an earlier month.
        enum Origin: Equatable {
            case plannedThisMonth
            case earlierPlanned
            case date(Date)
        }

        /// The month of an item the separated accounts left unpointed before the compared one (PUL-388).
        struct EarlierMonth: Equatable {
            let month: Int
            let year: Int
        }

        let target: Target
        let name: String
        let amount: Decimal
        var origin: Origin
        /// Set for an earlier month's item: its row reads « Carreleur, octobre ».
        var earlierMonth: EarlierMonth?
        /// Checking it alone settles the gap, and its amount is the gap to the cent.
        let isExact: Bool
        /// Its real state: a row tapped in this comparison stays listed, checked or not.
        var isChecked = false

        var id: String {
            switch target {
            case .transaction(let transaction): "tx-\(transaction.id)"
            case .budgetLine(let line): "bl-\(line.id)"
            }
        }

        /// What it is as money, whatever list it comes from: a saving shown widens the wording to savings.
        var kind: TransactionKind {
            switch target {
            case .transaction(let transaction): transaction.kind
            case .budgetLine(let line): line.kind
            }
        }
    }
}

extension ReconcileAccountsFlow.Suggestion {
    /// An item of the month's list to check, the way a suggestion shows it. Same id as the item.
    init(_ item: CurrentMonthStore.CheckableItem) {
        switch item {
        case .transaction(let transaction, _):
            self.init(
                target: .transaction(transaction), name: transaction.name, amount: transaction.amount,
                origin: .date(transaction.transactionDate), isExact: false
            )
        case .budgetLine(let line, _):
            self.init(
                target: .budgetLine(line), name: line.name, amount: line.amount,
                origin: .plannedThisMonth, isExact: false
            )
        }
    }
}

extension ReconcileAccountsFlow {
    /// Step 2 as the numbers stand, read again on every render.
    struct Comparison: Equatable {
        /// « À la banque »: the typed total.
        let accounts: Decimal
        /// The unchecked separated accounts worth exactly the gap: « son argent est sur ce compte ? » (PUL-388).
        let gapMatches: [Asset]
        /// One « Dont » line per chosen separated account. Empty: the step reads « Sur tes comptes ».
        let deductions: [AccountReconciliation.SeparatedDeduction]
        /// « Pour ton budget »: the bank minus the chosen accounts.
        let forBudget: Decimal
        /// The figure « Dans Pulpe, déjà pointé » shows: the Accueil's « Solde pointé ».
        let realized: Decimal
        /// The checked balance before this comparison's first check, once a check moved it: struck through.
        let realizedBefore: Decimal?
        /// What the gap reads: the realized balance plus the chosen accounts' values.
        let compared: Decimal
        /// Bank minus compared: below 0, my accounts have less than Pulpe.
        let gap: Decimal
        /// What the list shows: the ranked suggestions, the rows tapped, and the others once « Voir les autres » was tapped.
        let suggestions: [Suggestion]
        /// A saving among the ranked and tapped rows: the others « Voir les autres » adds never change the wording.
        let hasSaving: Bool
        /// The other items to check, not shown yet: « Voir les N autres à pointer ».
        let others: [Suggestion]
        let screen: AccountReconciliation.Screen
        /// What the checks of this comparison closed, once there is one.
        let found: Decimal?
        /// The day of the month the next period starts: « Reviens comparer le 25 ».
        let nextPayDay: Int
    }

    /// `payDayOfMonth` `nil` is the calendar month, which never says the salary may be early.
    func comparison(
        realizedBalance: Decimal, lines: [BudgetLine], transactions: [Transaction], payDayOfMonth: Int? = nil,
        separatedSections: [SeparatedAccountMovements], currency: SupportedCurrency,
        budgetItems: [CurrentMonthStore.CheckableItem] = []
    ) -> Comparison? {
        guard let totalCents, let breakdown = bankBreakdown(realizedBalance: realizedBalance) else { return nil }
        let gap = breakdown.gap
        let separated = separated(in: separatedSections, currency: currency)
        let gapMatches = AccountReconciliation.gapMatchingAccounts(
            gap: gap, offered: separatedAccounts, chosenIds: Array(chosenSeparatedIds)
        )
        let candidates = AccountReconciliation.rankedPointingCandidates(
            gap: gap, lines: lines, transactions: transactions, separated: separated
        )
        let allLines = lines + (separated?.lines ?? [])
        let allTransactions = transactions + (separated?.transactions ?? [])
        let target = gap.absoluteValue.rounded(2)
        let salary = salaryTiming(gap: gap, payDayOfMonth: payDayOfMonth)
        let ranked = suggestions(
            for: candidates, lines: allLines, transactions: allTransactions, gap: target
        )
        let touchedRows = touchedSuggestions(lines: lines, transactions: transactions, sections: separatedSections)
        let suggestions = Self.suggestionList(ranked: ranked, touched: touchedRows, places: touched.map(\.index))
        // The screen reads the ranked list only: the others never decide it.
        let taken = Set(suggestions.map(\.id))
        let others = othersToCheck(
            budgetItems: budgetItems, sections: separatedSections, currency: currency, excluding: taken
        ).map(suggestion(for:))
        let listed = isShowingOthers
            ? Self.suggestionList(ranked: ranked + others, touched: touchedRows, places: touched.map(\.index))
            : suggestions
        return Comparison(
            accounts: breakdown.bank, gapMatches: gapMatches,
            deductions: breakdown.deductions, forBudget: breakdown.forBudget,
            realized: realizedBalance, realizedBefore: realizedBefore(realizedBalance),
            compared: breakdown.compared, gap: gap,
            suggestions: listed, hasSaving: suggestions.contains { $0.kind == .saving },
            others: isShowingOthers ? [] : others,
            screen: AccountReconciliation.comparisonScreen(
                gap: gap, candidateCount: suggestions.filter { !$0.isChecked }.count, dismissed: isDismissed,
                salaryMaybeEarly: salary.isEarly, onList: onList
            ),
            found: found(compared: breakdown.compared, bank: breakdown.bank),
            nextPayDay: salary.nextPayDay
        )
    }

    /// The ranked candidates as rows, each read from the items it names.
    private func suggestions(
        for candidates: [AccountReconciliation.RankedPointingCandidate], lines: [BudgetLine],
        transactions: [Transaction], gap target: Decimal
    ) -> [Suggestion] {
        candidates.compactMap { candidate -> Suggestion? in
            // A line already partly consumed can settle the gap with an amount that is not the gap.
            let settles = candidate.remainingGap == 0
            switch candidate.source {
            case .budgetLine:
                return lines.first { $0.id == candidate.id }.map {
                    stamped(Suggestion(
                        target: .budgetLine($0), name: $0.name, amount: $0.amount,
                        origin: .plannedThisMonth, isExact: settles && $0.amount.rounded(2) == target
                    ))
                }
            case .transaction:
                return transactions.first { $0.id == candidate.id }.map {
                    stamped(Suggestion(
                        target: .transaction($0), name: $0.name, amount: $0.amount,
                        origin: .date($0.transactionDate), isExact: settles && $0.amount.rounded(2) == target
                    ))
                }
            }
        }
    }

    /// The month an earlier item is read in, set on its suggestion; the month's own items come back as they are.
    func stamped(_ suggestion: Suggestion) -> Suggestion {
        var stamped = suggestion
        for month in earlier where month.separatedAccounts.contains(where: { section in
            section.budgetLines.contains { "bl-\($0.id)" == suggestion.id }
                || section.transactions.contains { "tx-\($0.id)" == suggestion.id }
        }) {
            stamped.earlierMonth = .init(month: month.month, year: month.year)
            if case .budgetLine = suggestion.target { stamped.origin = .earlierPlanned }
        }
        return stamped
    }

    /// An item of a « Voir les autres » list as a row, with its month when it comes from an earlier one.
    func suggestion(for item: CurrentMonthStore.CheckableItem) -> Suggestion {
        stamped(Suggestion(item))
    }

    /// « sur un de ces comptes » once several balances are typed; hidden amounts keep the question readable.
    static func gapMatchQuestion(
        for account: Asset, currency: SupportedCurrency, hidesAmounts: Bool, manyBalanceRows: Bool
    ) -> String {
        if hidesAmounts {
            return manyBalanceRows
                ? AppLocale.string("\(account.name) a la valeur de l'écart : son argent est sur un de ces comptes ?")
                : AppLocale.string("\(account.name) a la valeur de l'écart : son argent est sur ce compte ?")
        }
        let value = account.latestValue.asMinusSignedInlineCurrency(currency)
        return manyBalanceRows
            ? AppLocale.string("\(account.name) vaut \(value) : son argent est sur un de ces comptes ?")
            : AppLocale.string("\(account.name) vaut \(value) : son argent est sur ce compte ?")
    }

    /// « Oui, le retirer, Chantier Dupont » once several accounts are asked about, so each button names its own.
    static func takeButtonLabel(for account: Asset, among count: Int) -> String {
        let title = AppLocale.string("Oui, le retirer")
        return count > 1 ? AppLocale.string("\(title), \(account.name)") : title
    }

    /// What VoiceOver reads on a row's circle: the row title, with its month for an earlier one.
    func pointLabel(of suggestion: Suggestion, isChecked: Bool) -> String {
        let title = title(of: suggestion)
        return isChecked ? AppLocale.string("\(title), pointé") : AppLocale.string("Pointer \(title)")
    }

    /// « Carreleur, octobre »: the item's name, then its month (and year when it is not the compared one's).
    func title(of suggestion: Suggestion) -> String {
        guard let earlierMonth = suggestion.earlierMonth else { return suggestion.name }
        let month = Formatters.monthNameInText(for: earlierMonth.month)
        let shown = comparedYear.map { $0 != earlierMonth.year } ?? false ? "\(month) \(earlierMonth.year)" : month
        return AppLocale.string("\(suggestion.name), \(shown)")
    }

    /// Whether the salary may be early, and the day the next budget month starts as the period rules date
    /// it. Not « end + 1 »: with a pay day of 31, February ends on the 28th and March starts on the 28th too.
    /// A start already reached (that 28th) is today's pay day: the one to come is the month after.
    private func salaryTiming(gap: Decimal, payDayOfMonth: Int?) -> (isEarly: Bool, nextPayDay: Int) {
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: now())
        let periods = BudgetPeriodCalculator.self
        let current = periods.periodIndex(periods.periodForDate(today, payDayOfMonth: payDayOfMonth))
        let startOf = { (index: Int) -> Date in
            let period = periods.periodFromIndex(index)
            return periods.periodDates(month: period.month, year: period.year, payDayOfMonth: payDayOfMonth).startDate
        }
        let next = startOf(current + 1)
        let start = next > today ? next : startOf(current + 2)
        let daysAway = calendar.dateComponents([.day], from: today, to: start).day ?? 0
        let isEarly = AccountReconciliation.isSalaryMaybeEarly(
            gap: gap, payDayOfMonth: payDayOfMonth, daysUntilNextPeriod: daysAway
        )
        return (isEarly, calendar.component(.day, from: start))
    }

    /// « Noter un revenu » from the reasons sheet answers what the sheet was opened on: the same gap on the same
    /// screen. A matching item synced meanwhile keeps the gap but brings the suggestions back; then nothing is
    /// written and the updated step shows.
    func submitReasonIncome(
        gap: Decimal, screen: AccountReconciliation.Screen, current: Comparison?,
        realizedBalance: Decimal, of loadedBudgetId: String
    ) async -> SubmitOutcome {
        guard gap > 0, let current, current.gap == gap, current.screen == screen else { return .ignored }
        return await submitAdjustment(realizedBalance: realizedBalance, of: loadedBudgetId)
    }

    /// Struck through only when it moved by a cent or more, as web and Android compare.
    private func realizedBefore(_ realizedBalance: Decimal) -> Decimal? {
        beforeChecks.flatMap { $0.realized.rounded(2) != realizedBalance.rounded(2) ? $0.realized : nil }
    }

    private func found(compared: Decimal, bank: Decimal) -> Decimal? {
        beforeChecks?.compared.map {
            AccountReconciliation.gapClosedByChecks(onAccounts: bank, comparedBefore: $0, compared: compared)
        }
    }

    func bankBreakdown(realizedBalance: Decimal) -> AccountReconciliation.BankBreakdown? {
        totalCents.map {
            AccountReconciliation.bankBreakdown(
                totalCents: $0, realizedBalance: realizedBalance, chosen: chosenSeparated
            )
        }
    }

    private func separated(
        in sections: [SeparatedAccountMovements], currency: SupportedCurrency
    ) -> AccountReconciliation.Separated? {
        let all = sections + earlier.flatMap(\.separatedAccounts)
        return chosenSeparated.isEmpty ? nil : AccountReconciliation.Separated(
            accounts: chosenSeparated, lines: all.flatMap(\.budgetLines),
            transactions: all.flatMap(\.transactions), baseCurrency: currency, now: now()
        )
    }

    /// The unchecked items of the chosen separated accounts: « Voir les autres » lists them with the budget's.
    func separatedItems(
        in sections: [SeparatedAccountMovements], currency: SupportedCurrency
    ) -> [CurrentMonthStore.CheckableItem] {
        guard let separated = separated(in: sections, currency: currency) else { return [] }
        let unchecked = AccountReconciliation.chosenUncheckedMovements(separated)
        return CurrentMonthStore.uncheckedItems(budgetLines: unchecked.lines, transactions: unchecked.transactions)
    }

    /// « Voir les autres à pointer »: the month's items and the chosen accounts' ones, minus the suggestions shown.
    /// A planned savings withdrawal is realized by its real income, whatever it already consumed: the API
    /// refuses to check it.
    func othersToCheck(
        budgetItems: [CurrentMonthStore.CheckableItem], sections: [SeparatedAccountMovements],
        currency: SupportedCurrency, excluding shown: Set<String>
    ) -> [CurrentMonthStore.CheckableItem] {
        (budgetItems + separatedItems(in: sections, currency: currency)).filter { item in
            if case .budgetLine(let line, _) = item, line.isPlannedSavingsWithdrawal { return false }
            return !shown.contains(item.id)
        }
    }

    /// The gap reads the month's « Solde pointé » plus the chosen separated accounts.
    func verdict(realizedBalance: Decimal) -> AccountReconciliation.Verdict? {
        guard let totalCents, let breakdown = bankBreakdown(realizedBalance: realizedBalance) else { return nil }
        return AccountReconciliation.verdict(totalCents: totalCents, realizedBalance: breakdown.compared)
    }
}

enum ReconcileEarlierMovements {
    /// What is left to point before the compared month; `nil` when the read fails, which blocks nothing.
    static func read(budgetId: String) -> () async -> [EarlierSeparatedMonth]? {
        { try? await BudgetService.shared.fetchEarlierSeparatedMovements(budgetId: budgetId) }
    }
}
