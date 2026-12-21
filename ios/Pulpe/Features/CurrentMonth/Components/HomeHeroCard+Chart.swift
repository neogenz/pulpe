import Charts
import SwiftUI

// MARK: - Monthly Trajectory

extension HomeHeroCard {
    /// The month as what is left of it, from one edge of the screen to the other (V2 `svg.edge`):
    /// an area under the real stroke for the days lived, today's dot with « aujourd'hui » written
    /// beside it, a dotted stroke to where the month lands if it keeps its pace, and the period's
    /// two dates at the ends. The scale starts at zero, so the area reads as what remains.
    @ViewBuilder
    var balanceChart: some View {
        if let trajectory {
            let projection = Self.projection(for: trajectory)
            let yDomain = Self.chartYDomain(for: trajectory)
            let stroke = isShort ? Color.textPrimary : Color.handMark
            Chart {
                // One day lived is a dot, not yet a stroke with something under it.
                if trajectory.today > 1 {
                    ForEach(trajectory.real) { point in
                        AreaMark(
                            x: .value("Jour", point.day),
                            yStart: .value("Base", yDomain.lowerBound),
                            yEnd: .value("Réel", Self.decimalValue(point.balance))
                        )
                        .interpolationMethod(.monotone)
                        .foregroundStyle(isShort ? Color.chartAreaShort : Color.chartArea)
                    }
                    ForEach(trajectory.real) { point in
                        LineMark(
                            x: .value("Jour", point.day),
                            y: .value("Réel", Self.decimalValue(point.balance)),
                            series: .value("Série", "Réel")
                        )
                        .interpolationMethod(.monotone)
                        .lineStyle(StrokeStyle(
                            lineWidth: DesignTokens.HomeChart.lineWidth, lineCap: .round, lineJoin: .round
                        ))
                        .foregroundStyle(stroke)
                    }
                }

                ForEach(projection) { point in
                    LineMark(
                        x: .value("Jour", point.day),
                        y: .value("Estimation finale", Self.decimalValue(point.balance)),
                        series: .value("Série", "Projection")
                    )
                    .interpolationMethod(.linear)
                    .lineStyle(StrokeStyle(
                        lineWidth: DesignTokens.HomeChart.trendWidth,
                        lineCap: .round,
                        dash: DesignTokens.HomeChart.trendDash
                    ))
                    .foregroundStyle(Color.textTertiary)
                    .opacity(settlingOpacity)
                }

                if let current = trajectory.real.last {
                    let note = Self.todayNote(
                        for: current, in: yDomain, today: trajectory.today, totalDays: trajectory.totalDays
                    )
                    PointMark(
                        x: .value("Aujourd’hui", current.day),
                        y: .value("Réel", Self.decimalValue(current.balance))
                    )
                    .symbolSize(DesignTokens.HomeChart.dotArea)
                    .foregroundStyle(stroke)
                    // Steps aside for the finger's dot: one dot on the plot at a time.
                    .opacity(restingOpacity)
                    .annotation(
                        position: note.position,
                        alignment: note.alignment,
                        overflowResolution: .init(x: .fit(to: .chart), y: .disabled)
                    ) {
                        Text("aujourd'hui")
                            .font(PulpeTypography.chartNote)
                            .foregroundStyle(Color.textPrimary)
                            .rotationEffect(DesignTokens.HandMarks.noteTilt, anchor: .bottomLeading)
                            .padding(note.insets)
                            .offset(note.offset)
                            .opacity(restingOpacity)
                    }
                }

                // The finger's day: a rule through the plot and a dot on the stroke it
                // reads. No text on the plot — the hero figure above says the value and
                // the line under it the day, the way a price chart hands its reading to the title.
                if let scrubDay {
                    let reading = Self.scrubReading(at: scrubDay, in: trajectory)
                    RuleMark(x: .value("Jour", reading.day))
                        .lineStyle(StrokeStyle(lineWidth: DesignTokens.BorderWidth.thin))
                        .foregroundStyle(Color.textTertiary)
                    // The dot sits on the stroke the day belongs to: real, else estimate.
                    if let value = reading.real ?? reading.estimate {
                        PointMark(
                            x: .value("Jour", reading.day),
                            y: .value("Lecture", Self.decimalValue(value))
                        )
                        .symbolSize(DesignTokens.HomeChart.dotArea)
                        .foregroundStyle(stroke)
                    }
                }
            }
            .chartOverlay { proxy in
                ZStack {
                    periodDates(trajectory, proxy: proxy)
                    scrubOverlay(proxy: proxy)
                }
            }
            .sensoryFeedback(.selection, trigger: scrubDay)
            .chartXScale(domain: 0 ... trajectory.totalDays)
            // The projection springs to its new end once the server has settled an entry;
            // under reduced motion it crossfades there instead.
            .animation(
                reduceMotion
                    ? .easeInOut(duration: DesignTokens.Animation.normal)
                    : DesignTokens.Animation.defaultSpring,
                value: Self.trend(for: trajectory)
            )
            .animation(
                settlePulse && !reduceMotion
                    ? .easeInOut(duration: 1.0).repeatForever(autoreverses: true)
                    : .easeInOut(duration: DesignTokens.Animation.fast),
                value: settlePulse
            )
            .onChange(of: isSettling, initial: true) { _, settling in
                settlePulse = settling
            }
            .chartPlotStyle { $0.padding(0) }
            .chartYScale(domain: yDomain)
            .chartXAxis(.hidden)
            .chartYAxis(.hidden)
            .chartLegend(.hidden)
            .frame(height: DesignTokens.HomeChart.height)
            .dynamicTypeSize(...DesignTokens.HomeChart.largestText)
            // Not blurred when amounts are hidden (V2 Accueil-masque): the shape carries no figure.
            // VoiceOver reads the whole trajectory from this label, the accessible route into a graph.
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Self.chartAccessibilityLabel(
                for: trajectory,
                currency: currency,
                amountsHidden: amountsHidden
            ))
            // After `.accessibilityElement(children:)`, so the identifier lands on the
            // element that speaks the trajectory rather than on the silent view above it.
            .accessibilityIdentifier("home-balance-chart")
        }
    }

    /// Pay day at the bottom left, on the area; the period's end at the right, under the strokes,
    /// or just above them when they leave no room below.
    private func periodDates(_ trajectory: BudgetFormulas.BalanceTrajectory, proxy: ChartProxy) -> some View {
        GeometryReader { geometry in
            if let start = trajectory.periodStart, let end = trajectory.periodEnd {
                let strokes = (trajectory.real + Self.projection(for: trajectory)).compactMap { point in
                    proxy.position(for: (x: point.day, y: Self.decimalValue(point.balance)))
                }
                let plot = geometry.size
                ZStack {
                    Text(Formatters.dayMonthLabel(for: start, abbreviated: true))
                        .foregroundStyle(isShort ? Color.textSecondary : Color.chartAreaInk)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
                    Text(Formatters.dayMonthLabel(for: end, abbreviated: true))
                        .foregroundStyle(Color.textSecondary)
                        .alignmentGuide(.bottom) { date in
                            let size = CGSize(width: date.width, height: date.height)
                            return date[.bottom] + Self.endDateLift(size: size, plot: plot, strokes: strokes)
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                }
                .padding(.horizontal, DesignTokens.HomeChart.dateInset)
                .padding(.bottom, DesignTokens.HomeChart.dateBottomInset)
            }
        }
        .font(PulpeTypography.footnote)
        .lineLimit(1)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// Where « aujourd'hui » is written. Up and to the right of the dot (V2 `Main`), unless the
    /// dot sits near the top of the plot, where there is no room: then under it, to its left so
    /// the dotted stroke leaving to the right never crosses it, or to its right on day 1, where
    /// the dot is on the plot's leading edge (V2 `Accueil-debut`). The second half of the period
    /// leaves no room to the right: the words go under a dot still high, else over it, inside the
    /// trailing edge.
    enum TodayNote: Equatable {
        case above, aboveLate, belowLeft, belowLate, belowRight

        var position: AnnotationPosition {
            switch self {
            case .above, .aboveLate: .topTrailing
            case .belowLeft, .belowLate: .bottomLeading
            case .belowRight: .bottomTrailing
            }
        }

        var alignment: Alignment {
            switch self {
            case .above, .aboveLate: .bottomLeading
            case .belowLeft, .belowLate: .topTrailing
            case .belowRight: .topLeading
            }
        }

        /// Inside the note, so the chart counts it when it keeps the words on screen: an offset is not.
        var insets: EdgeInsets {
            let edge = DesignTokens.HomeChart.dateInset
            return switch self {
            case .above, .belowRight: EdgeInsets()
            case .aboveLate: EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: edge)
            case .belowLeft, .belowLate:
                EdgeInsets(top: 0, leading: edge, bottom: 0, trailing: DesignTokens.HomeChart.todayNoteBelow.width)
            }
        }

        var offset: CGSize {
            switch self {
            case .above: DesignTokens.HomeChart.todayNoteAbove
            case .aboveLate: DesignTokens.HomeChart.todayNoteLate
            case .belowLeft: CGSize(width: 0, height: DesignTokens.HomeChart.todayNoteBelow.height)
            case .belowLate: DesignTokens.HomeChart.todayNoteBelowLate
            case .belowRight: DesignTokens.HomeChart.todayNoteBelow
            }
        }
    }

    static func todayNote(
        for point: BudgetFormulas.BalanceTrajectory.Point,
        in domain: ClosedRange<Double>,
        today: Int,
        totalDays: Int
    ) -> TodayNote {
        let isLate = Double(today) > Double(totalDays) * DesignTokens.HomeChart.todayNoteLateRatio
        guard writesTodayBelow(point, in: domain, isLate: isLate) else { return isLate ? .aboveLate : .above }
        guard !isLate else { return .belowLate }
        return today > 1 ? .belowLeft : .belowRight
    }

    /// The dot sits in the top share of the plot, with no room above it for the note, or late
    /// in the period with room under it.
    static func writesTodayBelow(
        _ point: BudgetFormulas.BalanceTrajectory.Point,
        in domain: ClosedRange<Double>,
        isLate: Bool
    ) -> Bool {
        let fromTop = (domain.upperBound - decimalValue(point.balance)) / (domain.upperBound - domain.lowerBound)
        return fromTop < (isLate
            ? DesignTokens.HomeChart.todayNoteLateRoomRatio
            : DesignTokens.HomeChart.todayNoteRoomRatio)
    }

    /// Today's dot steps aside while the finger's is on the plot.
    var restingOpacity: Double { scrubDay == nil ? 1 : 0 }

    /// The skeleton's own pulse on the dashed stroke while an entry settles —
    /// the same material the loading state uses, so "not final yet" reads the same way
    /// twice. Reduced motion holds the faded level without pulsing.
    var settlingOpacity: Double {
        guard isSettling else { return 1 }
        return settlePulse || reduceMotion ? DesignTokens.Opacity.settling : 1
    }

    /// How far the end date rises from the plot's bottom to clear the strokes that cross its width.
    nonisolated static func endDateLift(size: CGSize, plot: CGSize, strokes: [CGPoint]) -> CGFloat {
        let right = plot.width - DesignTokens.HomeChart.dateInset
        let left = right - size.width
        let crossings = zip(strokes, strokes.dropFirst()).flatMap { start, end -> [CGFloat] in
            guard end.x > start.x, start.x < right, end.x > left else { return [] }
            let slope = (end.y - start.y) / (end.x - start.x)
            return [max(start.x, left), min(end.x, right)].map { start.y + slope * ($0 - start.x) }
        }
        guard let highest = crossings.min(), let lowest = crossings.max() else { return 0 }
        let restingBottom = plot.height - DesignTokens.HomeChart.dateBottomInset
        guard lowest + DesignTokens.HomeChart.dateGap > restingBottom - size.height else { return 0 }
        return restingBottom - (highest - DesignTokens.HomeChart.dateGap)
    }

    /// The plan's straight fall, opening amount to planned remaining, over the whole period.
    static func plan(
        for trajectory: BudgetFormulas.BalanceTrajectory
    ) -> [BudgetFormulas.BalanceTrajectory.Point] {
        [
            .init(day: 0, balance: trajectory.plannedAvailable),
            .init(day: trajectory.totalDays, balance: trajectory.plannedBalance),
        ]
    }

    /// The days not yet lived, from what is left today to the trend's landing. Empty on the
    /// last day of the period, where there is nothing left to project.
    static func projection(
        for trajectory: BudgetFormulas.BalanceTrajectory
    ) -> [BudgetFormulas.BalanceTrajectory.Point] {
        guard trajectory.today < trajectory.totalDays,
              let current = trajectory.real.last else { return [] }
        return [current, .init(day: trajectory.totalDays, balance: trend(for: trajectory))]
    }

    static func trend(for trajectory: BudgetFormulas.BalanceTrajectory) -> Decimal {
        trajectory.trendBalance(priorDays: DesignTokens.Chart.trendPriorDays)
    }

    /// Speaks the curve as the board does: what the month opened with on pay day, what is left
    /// today, and where it lands if it carries on. The first day has nothing lived yet to speak.
    static func chartAccessibilityLabel(
        for trajectory: BudgetFormulas.BalanceTrajectory,
        currency: SupportedCurrency,
        amountsHidden: Bool
    ) -> String {
        guard !amountsHidden else {
            return AppLocale.string("Trajectoire d’atterrissage de la période, montants masqués.")
        }
        let amount = { (value: Decimal) in
            "\(value.isNegativeAtCent ? "\u{2212}" : "")\(value.absoluteValue.asAmount(for: currency))"
        }
        let opening = amount(trajectory.real.first?.balance ?? trajectory.plannedAvailable)
        let payDay = trajectory.periodStart.map { Formatters.dayMonthLabel(for: $0) } ?? ""
        let end = trajectory.periodEnd.map { Formatters.dayMonthLabel(for: $0) } ?? ""
        let landing = amount(trend(for: trajectory))
        guard trajectory.today > 1, let current = trajectory.real.last else {
            return AppLocale.string(
                "Ce qu’il te reste jour après jour : \(opening) à la paie du \(payDay), \(landing) estimés le \(end)."
            )
        }
        let today = amount(current.balance)
        return AppLocale.string(
            // swiftlint:disable:next line_length
            "Ce qu’il te reste jour après jour : \(opening) à la paie du \(payDay), \(today) aujourd’hui, \(landing) estimés le \(end)."
        )
    }

    /// From zero, or the lowest reading if the month goes below it, to the opening amount with a
    /// little sky above: the area under the stroke then reads as what is left of the month.
    static func chartYDomain(
        for trajectory: BudgetFormulas.BalanceTrajectory
    ) -> ClosedRange<Double> {
        // The trend counts only while it is drawn, so the last day's undrawn landing cannot
        // stretch the month.
        let values = (trajectory.real + projection(for: trajectory)).map { decimalValue($0.balance) }
        let lower = min(values.min() ?? 0, 0)
        let upper = max(values.max() ?? 0, lower + DesignTokens.Chart.minimumDomainPadding)
        return lower ... upper + (upper - lower) * DesignTokens.HomeChart.topSlackRatio
    }

    static func decimalValue(_ value: Decimal) -> Double {
        Double(truncating: value.rounded(2) as NSDecimalNumber)
    }
}
