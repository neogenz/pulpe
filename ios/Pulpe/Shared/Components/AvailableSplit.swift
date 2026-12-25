import SwiftUI

/// Where a month's money goes: a two-tone gauge (ink for the part already committed, green for
/// what remains) and its one-line legend. Shared by the budget hero and the model hero.
struct AvailableSplit: View {
    let expenses: Decimal
    let savings: Decimal
    let available: Decimal
    let currency: SupportedCurrency
    /// Part of the expenses already beyond their forecast; the end of the ink part turns ochre.
    var overrun: Decimal = 0
    var expensesLabel = AppLocale.string("Dépenses")

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    /// What the gauge draws, apart from the view so its cases can be tested on figures.
    struct Gauge: Equatable {
        let segments: [SegmentedBar.Segment]
        let trackColor: Color
        /// Share of the income already committed, rounded; nil when there is no income to share.
        let engagedPercent: Int?
    }

    /// A part at zero is not cited in the legend.
    enum Cited { case expenses, savings }

    static func cited(expenses: Decimal, savings: Decimal) -> [Cited] {
        (expenses > 0 ? [.expenses] : []) + (savings > 0 ? [.savings] : [])
    }

    /// The income is what is spent, saved and left: a negative `available` is the month's shortfall.
    static func gauge(expenses: Decimal, savings: Decimal, available: Decimal, overrun: Decimal = 0) -> Gauge {
        let committed = expenses + savings
        let income = committed + available
        let percent = income > 0 ? NSDecimalNumber(decimal: (committed / income * 100).rounded(0)).intValue : nil
        guard available >= 0 else {
            // Short month: the whole track is ochre and the ink is what the income covers.
            let covered = committed > 0 ? max(income, 0) / committed : 0
            let ink = SegmentedBar.Segment(fraction: NSDecimalNumber(decimal: covered).doubleValue, color: .textPrimary)
            return Gauge(
                segments: covered > 0 ? [ink] : [],
                trackColor: .financialOverBudget,
                engagedPercent: percent
            )
        }
        guard income > 0 else { return Gauge(segments: [], trackColor: .gaugeRemaining, engagedPercent: nil) }
        let beyond = min(max(overrun, 0), committed)
        var segments: [SegmentedBar.Segment] = []
        if committed - beyond > 0 {
            segments.append(.init(fraction: fraction(committed - beyond, of: income), color: .textPrimary))
        }
        if beyond > 0 {
            segments.append(.init(fraction: fraction(beyond, of: income), color: .financialOverBudget))
        }
        return Gauge(segments: segments, trackColor: .gaugeRemaining, engagedPercent: percent)
    }

    private static func fraction(_ part: Decimal, of whole: Decimal) -> Double {
        NSDecimalNumber(decimal: part / whole).doubleValue
    }

    private var gauge: Gauge {
        Self.gauge(expenses: expenses, savings: savings, available: available, overrun: overrun)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            SegmentedBar(
                segments: gauge.segments,
                trackColor: gauge.trackColor,
                height: DesignTokens.ProgressBar.heroHeight,
                style: .flush(gap: .appBackground)
            )
            legend
        }
    }

    /// « 79 % engagé » then « Dépenses 4’094.80 · Épargne 1’088 » on one line, stacked when the
    /// line does not fit (accessibility sizes, long German words, cents on both amounts).
    private var legend: some View {
        Group {
            if dynamicTypeSize.isAccessibilitySize {
                stackedLegend
            } else {
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.md) {
                        engagedLabel
                        Spacer(minLength: DesignTokens.Spacing.none)
                        figures(stacked: false).fixedSize()
                    }
                    stackedLegend
                }
            }
        }
        .font(PulpeTypography.captionRegular)
        .foregroundStyle(Color.textSecondary)
    }

    private var stackedLegend: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            engagedLabel
            figures(stacked: true)
        }
    }

    @ViewBuilder private var engagedLabel: some View {
        if let percent = gauge.engagedPercent {
            Text(engagedText(percent)).lineLimit(1)
        }
    }

    private func figures(stacked: Bool) -> some View {
        let layout = stacked
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: DesignTokens.Spacing.xs))
            : AnyLayout(HStackLayout(spacing: DesignTokens.Spacing.xs))
        let cited = Self.cited(expenses: expenses, savings: savings)
        return layout {
            if cited.contains(.expenses) { figure(expensesLabel, expenses) }
            if cited.count == 2, !stacked { Text(verbatim: "·").accessibilityHidden(true) }
            if cited.contains(.savings) { figure(AppLocale.string("Épargne"), savings) }
        }
    }

    private func figure(_ label: String, _ amount: Decimal) -> some View {
        HStack(spacing: DesignTokens.Spacing.xs) {
            Text(verbatim: label)
                .fixedSize()
            Text(verbatim: amount.asAmount(for: currency))
                .font(PulpeTypography.legendAmount)
                .foregroundStyle(Color.textPrimary)
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.floor)
                .sensitiveAmount()
        }
        .accessibilityElement(children: .combine)
    }

    /// The percentage in the amounts' face, inside the one translated sentence.
    private func engagedText(_ percent: Int) -> AttributedString {
        var text = AppLocale.attributed("**\(percent) %** engagé")
        for run in text.runs where run.inlinePresentationIntent == .stronglyEmphasized {
            text[run.range].font = PulpeTypography.legendAmount
            text[run.range].foregroundColor = Color.textPrimary
        }
        return text
    }
}

#Preview {
    AvailableSplit(expenses: 3006.80, savings: 1088, available: 1217.20, currency: .chf)
        .padding()
        .background(Color.appBackground)
}
