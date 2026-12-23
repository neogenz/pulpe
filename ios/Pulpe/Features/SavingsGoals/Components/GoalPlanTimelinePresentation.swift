import SwiftUI

struct GoalPlanTimelinePresentation {
    private static let openMonthsWindow = 3

    let months: [SavingsGoalPlanMonth]
    let isExpanded: Bool

    private var currentIndex: Int {
        months.firstIndex { $0.state == .current } ?? 0
    }

    private var collapsedMonths: [SavingsGoalPlanMonth] {
        guard !months.isEmpty else { return [] }
        let end = min(months.count, currentIndex + Self.openMonthsWindow + 1)
        return Array(months[currentIndex..<end])
    }

    var visibleMonths: [SavingsGoalPlanMonth] {
        isExpanded ? months : collapsedMonths
    }

    var hiddenCount: Int {
        max(0, months.count - visibleMonths.count)
    }

    var canToggle: Bool {
        collapsedMonths.count < months.count
    }

    var repairableMonths: [SavingsGoalPlanMonth] {
        months.filter(\.isRepairable)
    }

    /// A realised plan withdrawal is editable from the budget line that the
    /// plan created. Period matching alone is not enough: the same month may
    /// contain another income linked to the goal, including a legacy row whose
    /// origin is absent.
    static func budgetId(
        forFrozenMonth month: SavingsGoalPlanMonth,
        plannedWithdrawals: [SavingsGoalPlannedWithdrawal]
    ) -> String? {
        guard month.planWithdrawalConsumedAmount.rounded(2) > 0 else {
            return nil
        }
        return plannedWithdrawals.first {
            $0.month == month.month
                && $0.year == month.year
                && $0.origin == .planLinked
        }?.budgetId
    }
}

/// The plan read as a few ranges instead of one row per month. The current month stands
/// alone; the closed months and the months ahead group into runs that either carry a
/// prévision or carry none (« Rien de prévu »).
struct GoalMonthByMonthPresentation: Equatable {
    struct Segment: Identifiable, Equatable {
        enum Kind: Equatable { case past, current, planned, empty }

        let kind: Kind
        let months: [SavingsGoalPlanMonth]
        let title: String
        let subtitle: String
        let amount: Decimal?

        var id: Int { months.first?.id ?? 0 }
    }

    let segments: [Segment]

    init(months: [SavingsGoalPlanMonth], initialAmount: Decimal, currency: SupportedCurrency) {
        let current = months.first { $0.state == .current }
        let pastRuns = Self.runs(months.filter { $0.state == .past })
        let firstPointedRun = pastRuns.firstIndex { $0.first?.lines.isEmpty == false }
        var segments = pastRuns.indices.map { index in
            Self.pastSegment(
                pastRuns[index],
                initialAmount: index == firstPointedRun ? initialAmount : 0,
                // Each run shows what it added since the last pointed one, so the rows add up to
                // the total beside the title and the starting amount stays with the first of them.
                before: pastRuns[..<index].last { $0.first?.lines.isEmpty == false }?.last?.confirmedCumulative ?? 0,
                currentYear: current?.year,
                currency: currency
            )
        }
        if let current {
            segments.append(current.lines.isEmpty
                ? Self.runSegment([current], currentYear: current.year)
                : Self.currentSegment(current, currency: currency))
        }
        // Grouped first: an empty month left out still separates the planned months around it.
        segments += Self.runs(months.filter { $0.state == .future || $0.state == .gap })
            .map { $0.filter { !$0.lines.isEmpty || $0.isLeftToPlan } }
            .filter { !$0.isEmpty }
            .map { Self.runSegment($0, currentYear: current?.year) }
        self.segments = segments
    }

    /// What the plan holds until this month, as « Historique » totals it.
    var pastTotal: Decimal? {
        segments.last { $0.kind == .past }?.months.last?.confirmedCumulative
    }

    /// The figure beside « Historique ». A reached, paused or late goal already states its saved
    /// amount in the hero, so its rows carry the figures alone (V2 `Objectif-atteint`, `-en-pause`).
    func historyTotal(isSettled: Bool) -> Decimal? {
        isSettled ? nil : pastTotal
    }

    /// Consecutive months that all carry a prévision, or all carry none.
    private static func runs(_ months: [SavingsGoalPlanMonth]) -> [[SavingsGoalPlanMonth]] {
        var runs: [[SavingsGoalPlanMonth]] = []
        for month in months {
            if let last = runs.last?.last, last.lines.isEmpty == month.lines.isEmpty {
                runs[runs.count - 1].append(month)
            } else {
                runs.append([month])
            }
        }
        return runs
    }

    /// The first run with nothing planned: what « Planifier … » fills.
    var firstEmptyRun: Segment? {
        segments.first { $0.kind == .empty && $0.months.first?.state != .current }
    }

    /// « Planifier décembre à juin ».
    var planTitle: String? {
        firstEmptyRun.map { AppLocale.string("Planifier \(Self.rangeTitle($0.months, capitalized: false))") }
    }

    /// « Planifier … » on the repair path: exactly the months the repair writes.
    /// An unbroken run, or two months of the same year, read as « mars à mai »; a gap
    /// reads as a count, so the title never names a month the repair skips.
    static func repairTitle(_ months: [SavingsGoalPlanMonth]) -> String? {
        let repairable = months.filter(\.isRepairable)
        guard !repairable.isEmpty else { return nil }
        let isContiguous = zip(repairable, repairable.dropFirst()).allSatisfy {
            $1.year * 12 + $1.month == $0.year * 12 + $0.month + 1
        }
        let isSameYearPair = repairable.count <= 2 && repairable.first?.year == repairable.last?.year
        guard isSameYearPair || isContiguous else {
            return AppLocale.string("Planifier \(repairable.count) mois")
        }
        return AppLocale.string("Planifier \(rangeTitle(repairable, capitalized: false))")
    }

    /// « Mars à octobre », « Août et septembre », « Mars 2025 à juin 2026 », « Novembre »;
    /// « Janvier à juin 2027 » when the whole run sits in a year other than `currentYear`.
    static func rangeTitle(
        _ months: [SavingsGoalPlanMonth],
        capitalized: Bool = true,
        currentYear: Int? = nil
    ) -> String {
        guard let first = months.first, let last = months.last else { return "" }
        let firstName = capitalized
            ? Formatters.monthName(for: first.month)
            : Formatters.monthNameInText(for: first.month)
        if first.year != last.year {
            let end = "\(Formatters.monthNameInText(for: last.month)) \(last.year)"
            return AppLocale.string("\("\(firstName) \(first.year)") à \(end)")
        }
        let range: String
        if months.count == 1 {
            range = firstName
        } else {
            let lastName = Formatters.monthNameInText(for: last.month)
            range = months.count == 2
                ? AppLocale.string("\(firstName) et \(lastName)")
                : AppLocale.string("\(firstName) à \(lastName)")
        }
        guard let currentYear, last.year != currentYear else { return range }
        return "\(range) \(String(last.year))"
    }

    /// A closed run: what was pointed, or « Aucune prévision liée » with no amount.
    private static func pastSegment(
        _ months: [SavingsGoalPlanMonth],
        initialAmount: Decimal,
        before: Decimal,
        currentYear: Int?,
        currency: SupportedCurrency
    ) -> Segment {
        guard months.first?.lines.isEmpty == false else {
            let title = rangeTitle(months, currentYear: currentYear)
            return Segment(kind: .past, months: months, title: title, subtitle: emptySubtitle(months), amount: nil)
        }
        let pointed = months.count { $0.confirmedAmount > 0 }
        let pointedCopy = AppLocale.string("\(pointed) mois pointés")
        let subtitle = initialAmount > 0
            ? AppLocale.string("Départ \(initialAmount.asAmount(for: currency)) + \(pointedCopy)")
            : pointedCopy
        return Segment(
            kind: .past,
            months: months,
            title: rangeTitle(months, currentYear: currentYear),
            subtitle: subtitle,
            amount: months.last.map { $0.confirmedCumulative - before }
        )
    }

    private static func currentSegment(_ month: SavingsGoalPlanMonth, currency: SupportedCurrency) -> Segment {
        let checked = month.lines.compactMap { $0.checkedAt.flatMap(GoalHeroPresentation.parseTimestamp) }.max()
        let subtitle = checked.map { date -> String in
            let cumul = month.confirmedCumulative.asAmount(for: currency)
            return AppLocale.string("Pointé le \(date.dayMonthFormatted) · cumul \(cumul)")
        } ?? AppLocale.string("À pointer · cumul \(month.plannedCumulative.asAmount(for: currency))")
        return Segment(
            kind: .current,
            months: [month],
            title: Formatters.monthName(for: month.month),
            subtitle: subtitle,
            amount: month.plannedAmount
        )
    }

    private static func emptySubtitle(_ months: [SavingsGoalPlanMonth]) -> String {
        months.allSatisfy { !$0.hasBudget }
            ? AppLocale.string("Pas encore de budget")
            : AppLocale.string("Aucune prévision liée")
    }

    private static func runSegment(_ months: [SavingsGoalPlanMonth], currentYear: Int?) -> Segment {
        let title = rangeTitle(months, currentYear: currentYear)
        guard months.first?.lines.isEmpty == false else {
            return Segment(kind: .empty, months: months, title: title, subtitle: emptySubtitle(months), amount: nil)
        }
        let subtitle = months.count == 1
            ? AppLocale.string("Prévu")
            : AppLocale.string("\(months.count) mois prévus")
        return Segment(
            kind: .planned,
            months: months,
            title: title,
            subtitle: subtitle,
            amount: months.reduce(Decimal.zero) { $0 + $1.plannedAmount }
        )
    }
}
