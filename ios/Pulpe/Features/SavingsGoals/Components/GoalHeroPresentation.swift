import Foundation

/// Everything the goal hero card shows, resolved once from the server-computed
/// progression. A pure value on purpose: every line of the card is conditional,
/// and conditions buried in a `body` can only be checked by launching the app.
///
/// The card answers one question, « où j'en suis »: the saved figure against the
/// cible and the bar. The pace sentence is resolved here too, for « Ce mois-ci ». The
/// derived states (atteint, retard, en pause) speak in their own card below, so the
/// sentence stays quiet for them.
struct GoalHeroPresentation: Equatable {
    struct Bar: Equatable {
        let fraction: Double
        let percent: String
        /// « il reste X », « il manque X » or « cible atteinte le … ».
        let trailing: String?
        /// A paused goal draws its bar in grey.
        let isMuted: Bool
        let accessibilityLabel: String
    }

    /// The page subtitle under the goal name; keeps the identifier the detail UI
    /// tests read to tell which date variant a goal renders.
    struct DateLine: Equatable {
        let text: String
        let identifier: String?
    }

    let confirmedAmount: Decimal
    /// « Épargné sur 6'000 · dont 400 de départ ».
    let caption: String
    let dateLine: DateLine?
    let bar: Bar?
    let sentence: String?
    /// A goal reached, paused or late: its figure is settled and set smaller, without a note,
    /// since the card below says what to do (V2 `Objectif-atteint`, `-en-pause`, `-retard`).
    let isSettled: Bool
    /// « encore 7 mois », written by hand over the figure of a goal in progress.
    let note: String?
    /// « **500** par mois · Reste **3'500** », the legend of a goal in progress; the figures
    /// are the marked runs.
    let paceLegend: AttributedString?
    /// The legend names the monthly amount the deadline asks for, not only what is left.
    let showsRequiredPace: Bool

    init(
        progress: SavingsGoalProgress,
        status: SavingsGoalStatus,
        currency: SupportedCurrency,
        now: Date = .now
    ) {
        confirmedAmount = progress.confirmed
        caption = Self.makeCaption(progress, currency: currency)
        dateLine = Self.makeDateLine(progress)
        bar = Self.makeBar(progress, status: status, currency: currency)

        // The pace sentence belongs to the ordinary state only: a derived-state card
        // already says what to do when the goal is reached, late or paused.
        let isOrdinary = status == .active && !progress.isOverdue && progress.suggestCompletion != true
        sentence = isOrdinary ? Self.makeSentence(progress, currency: currency, now: now) : nil
        isSettled = !isOrdinary
        note = isOrdinary ? Self.makeNote(progress) : nil
        paceLegend = isOrdinary ? Self.makePaceLegend(progress, currency: currency) : nil
        showsRequiredPace = paceLegend != nil && (progress.required ?? 0) > 0
    }

    /// `monthsRemaining` counts the month being lived once the plan has started; the note never does.
    private static func makeNote(_ progress: SavingsGoalProgress) -> String? {
        guard progress.targetDateValue != nil, let remaining = progress.monthsRemaining else { return nil }
        let isCurrentInPlan = progress.months.contains { $0.state == .current && $0.isContributionEligible }
        let left = isCurrentInPlan ? remaining - 1 : remaining
        return left > 0 ? AppLocale.string("encore \(left) mois") : nil
    }

    private static func makePaceLegend(
        _ progress: SavingsGoalProgress,
        currency: SupportedCurrency
    ) -> AttributedString? {
        guard let target = progress.targetAmount, target > progress.confirmed else { return nil }
        let left = (target - progress.confirmed).asAmount(for: currency)
        guard let required = progress.required, required > 0 else {
            return AppLocale.attributed("Reste **\(left)**")
        }
        let pace = required.roundedUpToCent.asAmount(for: currency)
        return AppLocale.attributed("**\(pace)** par mois · Reste **\(left)**")
    }

    /// « Juin 2027 », or « juin 2027 » inside a sentence.
    static func monthYear(month: Int, year: Int, capitalized: Bool) -> String {
        let name = capitalized ? Formatters.monthName(for: month) : Formatters.monthNameInText(for: month)
        return "\(name) \(year)"
    }

    private static func components(_ date: Date) -> (month: Int, year: Int) {
        let parts = Calendar.current.dateComponents([.month, .year], from: date)
        return (parts.month ?? 1, parts.year ?? 0)
    }

    private static func makeCaption(_ progress: SavingsGoalProgress, currency: SupportedCurrency) -> String {
        let initial = progress.initialAmount > 0 ? progress.initialAmount.asAmount(for: currency) : nil
        switch (progress.targetAmount.map { $0.asAmount(for: currency) }, initial) {
        case let (target?, initial?): return AppLocale.string("Épargné sur \(target) · dont \(initial) de départ")
        case let (target?, nil): return AppLocale.string("Épargné sur \(target)")
        case let (nil, initial?): return AppLocale.string("Épargné, dont \(initial) de départ")
        case (nil, nil): return AppLocale.string("Épargné")
        }
    }

    private static func makeDateLine(_ progress: SavingsGoalProgress) -> DateLine? {
        let start = progress.startDateValue.map(components)
        let end = progress.targetDateValue.map(components)
        if let start, let end {
            // Two dates and an arrow: nothing to translate, so no catalog key.
            return DateLine(
                text: "\(monthYear(month: start.month, year: start.year, capitalized: true))"
                    + " → \(monthYear(month: end.month, year: end.year, capitalized: false))",
                identifier: "savingsGoalDeadlineRange"
            )
        }
        if let end {
            let date = monthYear(month: end.month, year: end.year, capitalized: false)
            return DateLine(text: AppLocale.string("Échéance \(date)"), identifier: "savingsGoalDeadlineDate")
        }
        if let start {
            let date = monthYear(month: start.month, year: start.year, capitalized: false)
            return DateLine(text: AppLocale.string("Depuis \(date)"), identifier: nil)
        }
        return nil
    }

    private static func makeBar(
        _ progress: SavingsGoalProgress,
        status: SavingsGoalStatus,
        currency: SupportedCurrency
    ) -> Bar? {
        guard let target = progress.targetAmount, target > 0 else { return nil }
        let percent = Decimal(progress.achievementPercent ?? 0).asPercentage()
        let left = target - progress.confirmed
        let trailing: String?
        if left <= 0 {
            trailing = lastCheckedDate(progress).map {
                AppLocale.string("cible atteinte le \($0.dayMonthFormatted)")
            } ?? AppLocale.string("cible atteinte")
        } else if progress.isOverdue {
            trailing = AppLocale.string("il manque \(left.asAmount(for: currency))")
        } else {
            trailing = AppLocale.string("il reste \(left.asAmount(for: currency))")
        }
        return Bar(
            fraction: progress.confirmedFraction ?? 0,
            percent: percent,
            trailing: trailing,
            isMuted: status == .paused,
            accessibilityLabel: AppLocale.string("\(percent) de la cible épargné")
        )
    }

    /// The day the last linked prévision was pointed: the day the cible was reached
    /// when the goal stands at or past it.
    static func lastCheckedDate(_ progress: SavingsGoalProgress) -> Date? {
        progress.months
            .flatMap(\.lines)
            .compactMap { $0.checkedAt.flatMap(parseTimestamp) }
            .max()
    }

    static func parseTimestamp(_ value: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return withFraction.date(from: value) ?? ISO8601DateFormatter().date(from: value)
    }

    /// « Vise X par mois pour finir en juin 2028. Depuis août, tu mets Y par mois. »
    /// The second half needs a closed month to have a rhythm to quote.
    private static func makeSentence(
        _ progress: SavingsGoalProgress,
        currency: SupportedCurrency,
        now: Date
    ) -> String? {
        /// A month of this year goes by its name alone.
        func name(_ date: Date) -> String {
            let (month, year) = components(date)
            return year == components(now).year
                ? Formatters.monthNameInText(for: month)
                : monthYear(month: month, year: year, capitalized: false)
        }
        var parts: [String] = []
        if let required = progress.required, required > 0, let deadline = progress.targetDateValue {
            let month = name(deadline)
            let amount = required.roundedUpToCent.asAmount(for: currency)
            parts.append(AppLocale.string("Vise \(amount) par mois pour finir en \(month)."))
        }
        if progress.hasClosedPlanMonth, progress.confirmedPace > 0, let start = progress.startDateValue {
            let month = name(start)
            let pace = progress.confirmedPace.asAmount(for: currency)
            parts.append(AppLocale.string("Depuis \(month), tu mets \(pace) par mois."))
        }
        return parts.isEmpty ? nil : parts.joined(separator: " ")
    }
}
