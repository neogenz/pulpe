import SwiftUI

/// The top of a goal's page, flat on the paper as the month's is (V2 `Objectif`): the amount
/// saved, highlighted, with « encore 7 mois » written over it, what it is saved against beside
/// « Ajuster mon plan », then the bar and its legend. A goal reached, paused or late sets its
/// figure smaller and leaves the note to the card below. Every line is decided in
/// `GoalHeroPresentation`.
struct GoalProgressHero: View {
    let presentation: GoalHeroPresentation
    let currency: SupportedCurrency
    /// Opens the simulator from the caption row; nil when the page offers no adjustment there.
    var onAdjust: (() -> Void)?

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.amountsHidden) private var amountsHidden
    @State private var tapTrigger = false

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            figure
            captionRow
            if let bar = presentation.bar {
                progressBar(bar)
                    .padding(.top, DesignTokens.Spacing.xs)
            }
        }
        .padding(.horizontal, DesignTokens.Spacing.xs)
        .frame(maxWidth: .infinity, alignment: .leading)
        // `.contain` scopes the identifier to the block; bare, it would propagate onto
        // every descendant and clobber their own identifiers.
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("savingsGoalProgressCard")
    }

    /// As on the month: the note leans over the page's top margin, its arrow beside the figure,
    /// and takes a line of its own at accessibility sizes.
    @ViewBuilder
    private var figure: some View {
        let amount = HeroAmount(
            amount: presentation.confirmedAmount,
            currency: currency,
            isHighlighted: true,
            size: presentation.isSettled ? .compact : .month
        )
        if let note = presentation.note {
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .trailing, spacing: DesignTokens.Spacing.xs) {
                    HandNote(text: note)
                    amount
                }
            } else {
                amount.overlay(alignment: .topTrailing) {
                    HandNote(text: note, showsArrow: true)
                        .padding(.trailing, DesignTokens.HandMarks.noteTrailingInset)
                        .offset(y: -DesignTokens.HandMarks.noteLift)
                }
            }
        } else {
            amount
        }
    }

    private var captionRow: some View {
        let stacks = dynamicTypeSize.isAccessibilitySize
        let layout = stacks
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: DesignTokens.Spacing.xs))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.md))
        return layout {
            Text(presentation.caption)
                .font(PulpeTypography.subheadline)
                .foregroundStyle(Color.textSecondary)
                .monospacedDigit()
                .sensitiveAmount()
            if let onAdjust {
                if !stacks { Spacer(minLength: DesignTokens.Spacing.sm) }
                Button {
                    tapTrigger.toggle()
                    onAdjust()
                } label: {
                    HStack(spacing: DesignTokens.Spacing.xxs) {
                        Text("Ajuster mon plan")
                        Image(systemName: "chevron.right").font(PulpeTypography.metricLabel)
                    }
                    .font(PulpeTypography.labelLarge)
                    .foregroundStyle(Color.pulpePrimary)
                    // 44pt hit area without growing the row (swiftui-hit-areas.md).
                    .expandedTapArea()
                }
                .textLinkButtonStyle()
                .sensoryFeedback(.impact(flexibility: .soft), trigger: tapTrigger)
                .accessibilityIdentifier("savingsGoalAdjustPlanButton")
            }
        }
        .frame(minHeight: DesignTokens.TapTarget.minimum, alignment: .leading)
    }

    /// Hidden amounts: VoiceOver reads the percentage only, as the screen blurs the rest.
    private func barAccessibilityLabel(_ bar: GoalHeroPresentation.Bar) -> String {
        let trailing = presentation.paceLegend == nil && !amountsHidden ? bar.trailing : nil
        return [bar.accessibilityLabel, trailing].compactMap(\.self).joined(separator: ", ")
    }

    private func progressBar(_ bar: GoalHeroPresentation.Bar) -> some View {
        VStack(spacing: DesignTokens.Spacing.sm) {
            GoalProgressTrack(
                fraction: bar.fraction,
                isMuted: bar.isMuted,
                fill: .gaugeRemaining,
                mutedFill: .pointRing,
                track: .chartAreaShort
            )
            .frame(height: DesignTokens.GoalHero.barHeight)
            .accessibilityElement()
            .accessibilityLabel(barAccessibilityLabel(bar))
            .accessibilityIdentifier("savingsGoalTargetProgressBar")
            HStack(alignment: .firstTextBaseline) {
                Text(bar.percent)
                    .font(PulpeTypography.legendAmount)
                    .foregroundStyle(Color.textPrimary)
                    .accessibilityHidden(true)
                Spacer(minLength: DesignTokens.Spacing.sm)
                legend(bar)
                    .sensitiveAmount()
            }
            .monospacedDigit()
        }
        .accessibilityElement(children: .contain)
    }

    /// « 500 par mois · Reste 3'500 » with its figures set apart, or what the settled bar says.
    @ViewBuilder
    private func legend(_ bar: GoalHeroPresentation.Bar) -> some View {
        if let pace = presentation.paceLegend {
            Text(highlighting: pace) { figure in
                figure.font(PulpeTypography.legendAmount).foregroundStyle(Color.textPrimary)
            }
            .font(PulpeTypography.captionRegular)
            .foregroundStyle(Color.textSecondary)
            .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)
            .minimumScaleFactor(DesignTokens.TextScale.compact)
            // Its own stop after the bar: the pace the page used to spell out in « Ce mois-ci ».
            .accessibilityHidden(amountsHidden)
            .accessibilityIdentifier(
                presentation.showsRequiredPace ? "savingsGoalRequiredPaceStat" : "savingsGoalPaceLegend"
            )
        } else if let trailing = bar.trailing {
            Text(trailing)
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
                .accessibilityHidden(true)
        }
    }
}

/// The V2 goal bar: a track under a green fill, grey once the goal is paused. The page's own
/// bar passes the felt palette; the history and the intro keep the default one.
struct GoalProgressTrack: View {
    let fraction: Double
    var isMuted = false
    var fill: Color = .pulpePrimary
    var mutedFill: Color = .textTertiary
    var track: Color = .sunk

    var body: some View {
        ZStack(alignment: .leading) {
            ProgressBarShape(progress: 1).fill(track)
            ProgressBarShape(progress: CGFloat(min(max(fraction, 0), 1)))
                .fill(isMuted ? mutedFill : fill)
                .animation(DesignTokens.Animation.gentleSpring, value: fraction)
        }
        .accessibilityHidden(true)
    }
}

/// A grey tile: label over its value (« Requis par mois », « Échéance »).
struct GoalHeroTile: View {
    let label: String
    let value: String

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
            Text(label)
                .font(PulpeTypography.caption)
                .foregroundStyle(Color.textSecondary)
            Text(value)
                .font(PulpeTypography.statAmount)
                .foregroundStyle(Color.textPrimary)
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.compact)
                .sensitiveAmount()
        }
        .padding(DesignTokens.Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.sunk, in: .rect(cornerRadius: DesignTokens.CornerRadius.card))
        .accessibilityElement(children: .combine)
    }
}
