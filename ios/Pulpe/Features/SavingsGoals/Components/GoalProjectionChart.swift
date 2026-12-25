import Charts
import SwiftUI

/// « Ta trajectoire » (PUL-12+, pilier A) — cumulative savings chart.
///
/// One solid line from the anchor to the target (`docs/SAVINGS.md` §10.1): what is saved so
/// far, then the confirmed balance plus the remaining planned contributions, over a flat
/// **Cible** rule, with the month the target is reached ringed.
struct GoalProjectionChart: View {
    let series: GoalProjectionSeries
    let currency: SupportedCurrency
    var height: CGFloat = DesignTokens.Chart.goalHeight

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.amountsHidden) private var amountsHidden

    var body: some View {
        Chart {
            if let target = series.target {
                RuleMark(y: .value("Cible", target))
                    .foregroundStyle(Color.textTertiary)
                    .lineStyle(StrokeStyle(
                        lineWidth: DesignTokens.BorderWidth.thin,
                        dash: DesignTokens.Chart.markerDash
                    ))
                    .annotation(position: .top, alignment: .leading) {
                        Text("Cible \(Decimal(target).asAmount(for: currency))")
                            .font(PulpeTypography.captionSemibold)
                            .foregroundStyle(Color.textPrimary)
                    }
            }

            RuleMark(y: .value("Base", series.valueDomain.lowerBound))
                .foregroundStyle(Color.outline)
                .lineStyle(StrokeStyle(lineWidth: DesignTokens.BorderWidth.thin))

            // One solid line from the first month to the deadline (V2 board): what is
            // already saved and what the plan adds read as the same money.
            ForEach(series.line) { point in
                AreaMark(
                    x: .value("Mois", point.index),
                    y: .value("Solde", point.value)
                )
                .interpolationMethod(.monotone)
                .foregroundStyle(Color.accentWash)

                LineMark(
                    x: .value("Mois", point.index),
                    y: .value("Solde", point.value)
                )
                .interpolationMethod(.monotone)
                .lineStyle(StrokeStyle(lineWidth: DesignTokens.BorderWidth.thick, lineCap: .round))
                .foregroundStyle(Color.financialSavings)
            }

            if let start = series.line.first {
                PointMark(x: .value("Mois", start.index), y: .value("Solde", start.value))
                    .symbolSize(DesignTokens.HomeChart.dotArea)
                    .foregroundStyle(Color.financialSavings)
            }

            if let crossing = series.crossingPoint {
                PointMark(x: .value("Mois", crossing.index), y: .value("Solde", crossing.value))
                    .symbol {
                        Circle()
                            .strokeBorder(Color.financialSavings, lineWidth: DesignTokens.BorderWidth.thick)
                            .background(Circle().fill(Color.sheetBackground))
                            .frame(
                                width: DesignTokens.Chart.goalCrossingRing,
                                height: DesignTokens.Chart.goalCrossingRing
                            )
                    }
            }
        }
        .chartXAxis {
            AxisMarks(values: series.ticks.map(\.index)) { value in
                if let index = value.as(Int.self), let tick = series.ticks.first(where: { $0.index == index }) {
                    // The edge ticks anchor by their outer side: centred, half the label leaves
                    // the frame and Swift Charts drops it.
                    AxisValueLabel(anchor: tickAnchor(index)) {
                        let isCrossing = index == series.crossingPoint?.index
                        Text(tick.label)
                            .font(isCrossing ? PulpeTypography.captionSemibold : PulpeTypography.captionRegular)
                            .foregroundStyle(isCrossing ? Color.textPrimary : Color.textSecondary)
                    }
                }
            }
        }
        .chartYAxis(.hidden)
        .chartLegend(.hidden)
        .chartYScale(domain: series.valueDomain)
        // Like Accueil's plot: at a fixed height, larger dates write over each other.
        .dynamicTypeSize(...DesignTokens.HomeChart.largestText)
        .frame(height: height)
        .animation(reduceMotion ? nil : DesignTokens.Animation.gentleSpring, value: series)
        .sensitiveAmount()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Trajectoire d'épargne")
        .accessibilityValue(Self.accessibilitySummary(series: series, currency: currency, amountsHidden: amountsHidden))
    }

    static func accessibilitySummary(
        series: GoalProjectionSeries,
        currency: SupportedCurrency,
        amountsHidden: Bool
    ) -> String {
        guard !amountsHidden else { return AppLocale.string("Montant masqué") }
        let confirmed = Decimal(series.confirmed.last?.value ?? 0).asCurrency(currency)
        let projection = Decimal(series.projection.last?.value ?? 0).asCurrency(currency)
        guard let target = series.target else {
            return AppLocale.string("Épargné \(confirmed), projection planifiée \(projection)")
        }
        let targetLabel = Decimal(target).asCurrency(currency)
        return AppLocale.string(
            "Épargné \(confirmed), projection planifiée \(projection), cible \(targetLabel)"
        )
    }

    private func tickAnchor(_ index: Int) -> UnitPoint {
        // Only a tick on the plot's edge leans inward; one further in stays centred on its point.
        if index == series.line.last?.index { return .topTrailing }
        if index == series.line.first?.index { return .topLeading }
        return .top
    }
}

// MARK: - Read-mode section

/// « Ta trajectoire » (pilier A) — the read-mode chart section on the goal detail:
/// title, chart, and the two metrics (écart de pointage + date d'atteinte estimée).
/// Both metrics are neutral information (RG-002): a positive gap is a pointing lag,
/// never an alert. The caller gates the whole section on
/// `GoalProjectionSeries.hasDrawableLine`.
struct GoalTrajectorySection: View {
    let progress: SavingsGoalProgress
    /// Injectée par le parent (qui gate déjà sur `hasDrawableLine` avec la
    /// même instance) — la re-dériver ici doublait la lecture par render.
    let series: GoalProjectionSeries
    let currency: SupportedCurrency

    /// `cumulativeGap` = prévu cumulé − (pointé − retraits déjà survenus),
    /// never clamped: positive is a pointing LAG, negative an advance. The
    /// accounting signed value (`+300 CHF`) read as good news on a lag — the
    /// copy spells the direction out instead; zero gap carries no amount.
    static func gapCopy(for gap: Decimal, currency: SupportedCurrency) -> (lead: String, amount: String?) {
        // Le référent est dans le libellé : le hero juge la CIBLE, cette métrique
        // juge le PLAN. Sans le mot, les deux verdicts se lisaient comme un doublon.
        if gap.rounded(2) > 0 { return (AppLocale.string("En retard sur ton plan"), gap.asCurrency(currency)) }
        if gap.rounded(2) < 0 {
            return (AppLocale.string("En avance sur ton plan"), gap.absoluteValue.asCurrency(currency))
        }
        return (AppLocale.string("Pile sur ton plan"), nil)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SectionHeader(title: AppLocale.string("Ta trajectoire"))
                .accessibilityIdentifier("savingsGoalTrajectoryTitle")

            VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
                GoalProjectionChart(series: series, currency: currency)

                HStack(alignment: .top, spacing: DesignTokens.Spacing.lg) {
                    let gap = Self.gapCopy(for: progress.cumulativeGap, currency: currency)
                    metric(
                        label: gap.lead,
                        value: gap.amount,
                        isSensitive: true
                    )

                    Spacer(minLength: DesignTokens.Spacing.md)

                    if let completion = progress.estimatedCompletion {
                        metric(
                            label: AppLocale.string("Atteinte estimée"),
                            value: periodLabel(completion),
                            isSensitive: false,
                            identifier: "savingsGoalEstimatedCompletion"
                        )
                    }
                }
            }
            .pulpeCard()
        }
    }

    @ViewBuilder
    private func metric(
        label: String,
        value: String?,
        isSensitive: Bool,
        identifier: String? = nil
    ) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
            Text(label)
                .font(PulpeTypography.metricLabel)
                .foregroundStyle(Color.textSecondary)
                .ifLet(identifier) { view, id in view.accessibilityIdentifier(id) }
            if let value {
                Text(value)
                    .font(PulpeTypography.metricLabelBold)
                    .foregroundStyle(Color.textPrimary)
                    .monospacedDigit()
                    .modifier(SensitiveIf(isSensitive))
            }
        }
    }

    private func periodLabel(_ period: BudgetPeriod) -> String {
        "\(Formatters.monthName(for: period.month)) \(period.year)"
    }
}

/// Applies `.sensitiveAmount()` only for amount metrics (the ETA period is not).
private struct SensitiveIf: ViewModifier {
    let isSensitive: Bool
    init(_ isSensitive: Bool) { self.isSensitive = isSensitive }

    func body(content: Content) -> some View {
        if isSensitive { content.sensitiveAmount() } else { content }
    }
}

// MARK: - Series model + builders

/// Pre-computed, index-based series for `GoalProjectionChart`. Building lives off
/// the view body so the chart stays a pure renderer (reused read + simulation).
struct GoalProjectionSeries: Equatable {
    private static let minimumTickSeparation = 3

    struct Point: Identifiable, Equatable {
        let index: Int
        let value: Double
        var id: Int { index }
    }

    struct Tick: Identifiable, Equatable {
        let index: Int
        let label: String
        var id: Int { index }
    }

    let confirmed: [Point]
    let projection: [Point]
    let target: Double?
    let ticks: [Tick]

    var isEmpty: Bool { confirmed.isEmpty && projection.isEmpty }

    /// The balance month by month: the confirmed months, then the plan from the current one.
    var line: [Point] { Self.line(confirmed: confirmed, projection: projection) }

    /// The first month whose balance reaches the target, ringed on the chart.
    var crossingPoint: Point? { Self.crossingPoint(in: line, target: target) }

    static func line(confirmed: [Point], projection: [Point]) -> [Point] {
        guard let start = projection.first?.index else { return confirmed }
        return confirmed.filter { $0.index < start } + projection
    }

    static func crossingPoint(in line: [Point], target: Double?) -> Point? {
        guard let target, target > 0 else { return nil }
        return line.first { $0.value >= target }
    }

    /// Gates « Ta trajectoire »: a line needs two points, confirmed or projected.
    /// On day 1 the planned curve alone already draws the road to the target,
    /// so the chart shows from creation, as on the webapp. A lone dot stays hidden.
    var hasDrawableLine: Bool { confirmed.count >= 2 || projection.count >= 2 }

    /// Vertical domain of the chart, padded on whichever ends are in play.
    ///
    /// The floor stays at 0 on a normal goal — an épargne curve reads from
    /// zero, and starting the axis at the first balance would fake a slope.
    /// It only drops below when a balance genuinely goes negative: the server
    /// never clamps one to 0 (`docs/SAVINGS.md`), so a negative has to dig.
    /// Pinned at 0 it flattened against the axis and read as zero, hiding the
    /// very incoherence the negative is there to signal.
    var valueDomain: ClosedRange<Double> {
        let values = (confirmed + projection).map(\.value)
        let low = min(values.min() ?? 0, 0)
        let candidate = max(values.max() ?? 0, target ?? 0)
        // Swift Charts crashes on a zero-height domain — guarantee a positive range.
        let high = candidate <= low ? low + 1 : candidate
        let padding = max((high - low) * 0.08, 1)
        return (low < 0 ? low - padding : low) ... (high + padding)
    }

    /// Read mode: confirmed balance through the current month, then the planned
    /// balance projection through the deadline.
    static func read(from progress: SavingsGoalProgress) -> GoalProjectionSeries {
        let months = progress.months
        guard !months.isEmpty else { return .empty }

        let currentIndex = months.firstIndex { $0.state == .current } ?? months.count - 1
        let lastIndex = months.count - 1
        let target = progress.targetAmount.map(double)
        var confirmed = months.prefix(currentIndex + 1).enumerated()
            .map { Point(index: $0.offset, value: double($0.element.confirmedCumulative)) }
        confirmed[confirmed.count - 1] = Point(index: currentIndex, value: double(progress.confirmed))

        let projected = progress.projected ?? progress.plannedProjection
        var projection = [Point(index: currentIndex, value: double(progress.confirmed))]
        if currentIndex == lastIndex {
            projection[0] = Point(index: currentIndex, value: double(projected))
        } else {
            // `projectedCumulative` is the server's own end-of-month balance:
            // confirmed acquired, remaining plan added, real AND announced
            // withdrawals subtracted. The running sum below only ever adds
            // contributions, so on its own a withdrawal month never dug into the
            // curve — the line ran above the truth from that month on and the
            // last point snapped down onto the API's endpoint. It survives as the
            // fallback for a payload served before the field existed.
            var cumulative = progress.confirmed
            for index in currentIndex ... lastIndex {
                cumulative += max(0, months[index].plannedAmount - months[index].confirmedAmount)
                if index > currentIndex {
                    projection.append(Point(
                        index: index,
                        value: double(months[index].projectedCumulative ?? cumulative)
                    ))
                }
            }
            // The endpoint stays in the same net family as every other point.
            // `projected` collapses to `plannedProjection` on a goal with no
            // target amount or no deadline, and that figure ignores retraits by
            // design — closing a net curve with it made the line dip on the
            // retrait month then climb back on the last one with no money
            // moving. It now only closes a legacy curve, which has no net
            // balance to close with; there the API still owns the endpoint and
            // absorbs decimal rounding.
            projection[projection.count - 1] = Point(
                index: lastIndex,
                value: double(months[lastIndex].projectedCumulative ?? projected)
            )
        }

        let crossing = crossingPoint(in: line(confirmed: confirmed, projection: projection), target: target)
        return GoalProjectionSeries(
            confirmed: confirmed,
            projection: projection,
            target: target,
            ticks: ticks(for: months, currentIndex: currentIndex, crossing: crossing?.index)
        )
    }

    /// Simulation mode: Pointé unchanged, Projection follows the edited plan
    /// (`simulatedCumulative`) while the confirmed balance stays unchanged.
    static func simulation(
        from result: SavingsPlanCalculator.SimulationResult,
        targetAmount: Decimal?,
        confirmedAmount: Decimal
    ) -> GoalProjectionSeries {
        let months = result.months
        guard !months.isEmpty else { return .empty }

        let currentIndex = months.firstIndex { $0.month.state == .current } ?? months.count - 1
        let lastIndex = months.count - 1
        var confirmed = months.prefix(currentIndex + 1).enumerated()
            .map { Point(index: $0.offset, value: double($0.element.month.confirmedCumulative)) }
        confirmed[confirmed.count - 1] = Point(index: currentIndex, value: double(confirmedAmount))

        var projection = [Point(index: currentIndex, value: double(confirmedAmount))]
        if currentIndex == lastIndex {
            projection[0] = Point(index: currentIndex, value: double(result.simulatedFinal))
        } else {
            // Same rule as read mode: `simulatedCumulative` is the calculator's
            // own end-of-month balance and already subtracts real and announced
            // withdrawals, which a running sum of movements cannot see. It is
            // also the figure each editable row displays, so the curve and the
            // rows now quote one number instead of two.
            for index in (currentIndex + 1) ... lastIndex {
                projection.append(Point(index: index, value: double(months[index].simulatedCumulative)))
            }
            projection[projection.count - 1] = Point(index: lastIndex, value: double(result.simulatedFinal))
        }

        let target = targetAmount.map(double)
        let crossing = crossingPoint(in: line(confirmed: confirmed, projection: projection), target: target)
        return GoalProjectionSeries(
            confirmed: confirmed,
            projection: projection,
            target: target,
            ticks: ticks(for: months.map(\.month), currentIndex: currentIndex, crossing: crossing?.index)
        )
    }

    static let empty = GoalProjectionSeries(confirmed: [], projection: [], target: nil, ticks: [])

    // MARK: - Helpers

    /// The current month, the deadline, the month the target is reached, and the first month
    /// when it stands apart. « nov. », or « nov. 2026 » once the plan spans more than a year
    /// and a month name could mean two dates.
    static func ticks(for months: [SavingsGoalPlanMonth], currentIndex: Int, crossing: Int? = nil) -> [Tick] {
        guard !months.isEmpty else { return [] }

        let lastIndex = months.count - 1
        var indices = [currentIndex, lastIndex]
        if currentIndex >= minimumTickSeparation {
            indices.append(0)
        }
        let showsYear = months.count > 12
        // On a long plan a label with its year is wide: « juin 2027 » would cover « août 2027 » or
        // « déc. 2026 ». Within a third of the plan the deadline keeps its tick over the crossing
        // month, which the sentence under the chart names anyway; the crossing month wins over the rest.
        let crowding = showsYear ? max(minimumTickSeparation, months.count / 3 + 1) : 0
        if let crossing, crossing == lastIndex || lastIndex - crossing >= crowding {
            indices.append(crossing)
            indices.removeAll { $0 != 0 && $0 != crossing && $0 != lastIndex && abs($0 - crossing) < crowding }
        }
        let uniqueIndices = Set(indices).sorted()
        return uniqueIndices.compactMap { index in
            guard months.indices.contains(index) else { return nil }
            let month = months[index]
            return Tick(index: index, label: tickLabel(month: month.month, year: month.year, showsYear: showsYear))
        }
    }

    private static func tickLabel(month: Int, year: Int, showsYear: Bool) -> String {
        var components = DateComponents()
        components.year = year
        components.month = month
        components.day = 1
        guard let date = Calendar.current.date(from: components) else { return "" }
        return (showsYear ? Formatters.shortMonthYear : Formatters.shortMonth).string(from: date)
    }

    private static func double(_ value: Decimal) -> Double {
        NSDecimalNumber(decimal: value).doubleValue
    }
}
