import Charts
import SwiftUI

// MARK: - Monthly Trajectory

extension HomeHeroCard {
    /// The month as what is left of it, from one edge of the screen to the other (V2 `svg.edge`):
    /// an area under the real stroke for the days lived, today's dot with « aujourd'hui » written
    /// beside it, a dotted stroke to where the month lands if it keeps its pace, and the period's
    /// two dates at the ends. The scale starts at zero, so the area reads as what remains.
    @ViewBuilder
    func balanceChart(
        height: CGFloat = DesignTokens.HomeChart.height,
        dateBottomInset: CGFloat = DesignTokens.HomeChart.dateBottomInset
    ) -> some View {
        if let trajectory {
            curve(of: trajectory, height: height, dateBottomInset: dateBottomInset)
                .chartOverlay { proxy in
                    ZStack {
                        periodDates(trajectory, proxy: proxy, bottomInset: dateBottomInset)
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
                .chartYScale(domain: Self.chartYDomain(for: trajectory))
                .chartXAxis(.hidden)
                .chartYAxis(.hidden)
                .chartLegend(.hidden)
                .frame(height: height)
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { chartWidth = $0 }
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

    /// The strokes, today's mark and the finger's.
    private func curve(
        of trajectory: BudgetFormulas.BalanceTrajectory, height: CGFloat, dateBottomInset: CGFloat
    ) -> some View {
        let projection = Self.projection(for: trajectory)
        let yDomain = Self.chartYDomain(for: trajectory)
        let stroke = isShort ? Color.textPrimary : Color.handMark
        return Chart {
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

            todayMark(
                in: trajectory, yDomain: yDomain, stroke: stroke, height: height, dateBottomInset: dateBottomInset
            )
            scrubMarks(in: trajectory, stroke: stroke)
        }
    }

    /// Today's dot, « aujourd'hui » written beside it.
    @ChartContentBuilder
    private func todayMark(
        in trajectory: BudgetFormulas.BalanceTrajectory,
        yDomain: ClosedRange<Double>,
        stroke: Color,
        height: CGFloat,
        dateBottomInset: CGFloat
    ) -> some ChartContent {
        if let current = trajectory.real.last {
            let note = Self.todayNote(
                for: current, in: yDomain, today: trajectory.today, totalDays: trajectory.totalDays,
                lateRoomRatio: Self.todayNoteLateRoomRatio(height: height, dateBottomInset: dateBottomInset)
            )
            let lift = Self.todayNoteLift(note, for: trajectory, over: PeriodDates(
                plot: CGSize(width: chartWidth, height: height), leadingInset: pane?.frame.insets.leading ?? 0,
                bottomInset: dateBottomInset, start: startDateSize, end: endDateSize
            ))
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
                    .offset(y: -lift)
                    .opacity(restingOpacity)
            }
        }
    }

    /// The finger's day: a rule through the plot and a dot on the stroke it
    /// reads. No text on the plot — the hero figure above says the value and
    /// the line under it the day, the way a price chart hands its reading to the title.
    @ChartContentBuilder
    private func scrubMarks(in trajectory: BudgetFormulas.BalanceTrajectory, stroke: Color) -> some ChartContent {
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

    /// Pay day at the bottom left, on the area; the period's end at the right, under the strokes,
    /// or just above them when they leave no room below.
    private func periodDates(
        _ trajectory: BudgetFormulas.BalanceTrajectory, proxy: ChartProxy, bottomInset: CGFloat
    ) -> some View {
        GeometryReader { geometry in
            if let start = trajectory.periodStart, let end = trajectory.periodEnd {
                let strokes = (trajectory.real + Self.projection(for: trajectory)).compactMap { point in
                    proxy.position(for: (x: point.day, y: Self.decimalValue(point.balance)))
                }
                let plot = geometry.size
                ZStack {
                    Text(Formatters.dayMonthLabel(for: start, abbreviated: true))
                        .foregroundStyle(isShort ? Color.textSecondary : Color.chartAreaInk)
                        .onGeometryChange(for: CGSize.self) { $0.size } action: { startDateSize = $0 }
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
                    Text(Formatters.dayMonthLabel(for: end, abbreviated: true))
                        .foregroundStyle(Color.textSecondary)
                        .onGeometryChange(for: CGSize.self) { $0.size } action: { endDateSize = $0 }
                        .alignmentGuide(.bottom) { date in
                            let size = CGSize(width: date.width, height: date.height)
                            return date[.bottom] + Self.endDateLift(
                                size: size, plot: plot, strokes: strokes, bottomInset: bottomInset
                            )
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                }
                .padding(.leading, pane?.frame.insets.leading ?? 0)
                .padding(.horizontal, DesignTokens.HomeChart.dateInset)
                .padding(.bottom, bottomInset)
            }
        }
        .font(PulpeTypography.footnote)
        .lineLimit(1)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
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
    nonisolated static func endDateLift(
        size: CGSize,
        plot: CGSize,
        strokes: [CGPoint],
        bottomInset: CGFloat = DesignTokens.HomeChart.dateBottomInset
    ) -> CGFloat {
        let right = plot.width - DesignTokens.HomeChart.dateInset
        let left = right - size.width
        let crossings = zip(strokes, strokes.dropFirst()).flatMap { start, end -> [CGFloat] in
            guard end.x > start.x, start.x < right, end.x > left else { return [] }
            let slope = (end.y - start.y) / (end.x - start.x)
            return [max(start.x, left), min(end.x, right)].map { start.y + slope * ($0 - start.x) }
        }
        guard let highest = crossings.min(), let lowest = crossings.max() else { return 0 }
        let restingBottom = plot.height - bottomInset
        guard lowest + DesignTokens.HomeChart.dateGap > restingBottom - size.height else { return 0 }
        // Never down: strokes that all pass under the date leave it where it rests.
        return max(0, restingBottom - (highest - DesignTokens.HomeChart.dateGap))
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
