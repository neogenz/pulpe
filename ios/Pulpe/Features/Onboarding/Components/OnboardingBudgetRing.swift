import SwiftUI

/// The welcome screen's sample ring: what is left of the income once charges (amber) and
/// savings (mint) are taken. An overrun adds a coral arc around it.
struct OnboardingBudgetRing: View {
    let income: Decimal
    let charges: Decimal
    let savings: Decimal
    let currency: SupportedCurrency
    /// Centre sub-line, the currency code when nil.
    var subtitle: String?
    /// Draws the ring in once on appear, as the welcome sample does.
    var drawsIn = false

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var isDrawnIn = false

    /// How much of the ring is drawn: 0 until a drawing-in ring has appeared.
    private var drawn: Double { drawsIn && !reduceMotion && !isDrawnIn ? 0 : 1 }

    private var available: Decimal { income - charges - savings }
    private var isOverrun: Bool { available < 0 }
    private var spent: Double { NSDecimalNumber(decimal: charges + savings).doubleValue }
    /// The ring spans the income, or what is spent when that goes past it.
    private var span: Double { max(NSDecimalNumber(decimal: income).doubleValue, spent) }

    private func fraction(_ value: Decimal) -> Double {
        span > 0 ? NSDecimalNumber(decimal: value).doubleValue / span : 0
    }

    /// Half of what separates two segments, as a fraction of the ring: the round caps reach
    /// half a stroke past each end, so the clear gap needs that much on top.
    private var capInset: Double {
        (DesignTokens.Entry.ringStroke + DesignTokens.Entry.ringSegmentGap) / 2
            / (Double.pi * DesignTokens.Entry.ringSize)
    }

    var body: some View {
        let chargesEnd = fraction(charges)
        let savingsEnd = chargesEnd + fraction(savings)
        let restEnd = span > 0 ? 1.0 : 0
        // A lone segment closes the ring: a gap only reads as one between two colours.
        let shown = [chargesEnd, savingsEnd - chargesEnd, restEnd - savingsEnd].filter { $0 > 2 * capInset }.count
        let inset = shown > 1 ? capInset : 0
        ZStack {
            // The empty ring's placeholder only: under the segments it would show through
            // their gaps as a halo around each rounded end.
            Circle()
                .stroke(
                    Color.heroInk.opacity(DesignTokens.Opacity.badgeBackground),
                    lineWidth: DesignTokens.Entry.ringStroke
                )
                .opacity(span > 0 ? 0 : 1)
            segment(from: 0, to: chargesEnd, inset: inset, color: .heroAccentCaution)
            segment(from: chargesEnd, to: savingsEnd, inset: inset, color: .heroAccentPositive)
            segment(from: savingsEnd, to: restEnd, inset: inset, color: .heroInk)
            if isOverrun {
                Circle()
                    .trim(from: 0, to: fraction(-available) * drawn)
                    .stroke(
                        Color.heroAccentDeficit,
                        style: StrokeStyle(lineWidth: DesignTokens.Entry.ringOverflowStroke, lineCap: .round)
                    )
                    .rotationEffect(.degrees(-90))
                    .padding(-DesignTokens.Entry.ringOverflowGap)
            }
            centre
        }
        .frame(width: DesignTokens.Entry.ringSize, height: DesignTokens.Entry.ringSize)
        .padding(DesignTokens.Entry.ringOverflowGap)
        .animation(reduceMotion ? nil : DesignTokens.Animation.gentleSpring, value: available)
        .animation(reduceMotion ? nil : DesignTokens.Animation.gentleSpring, value: income)
        .onAppear {
            guard drawsIn, !reduceMotion else { return }
            withAnimation(DesignTokens.Animation.ringDrawIn.delay(DesignTokens.Animation.staggerStep * 4)) {
                isDrawnIn = true
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(centreLabel)
        .accessibilityValue(available.magnitude.asCurrency(currency))
    }

    /// A rounded arc with clear space at both ends. One too short to clear its caps fades out
    /// instead of shrinking to a dot.
    private func segment(from start: Double, to end: Double, inset: Double, color: Color) -> some View {
        let from = start * drawn + inset
        let to = max(from, end * drawn - inset)
        return Circle()
            .trim(from: from, to: to)
            .stroke(color, style: StrokeStyle(lineWidth: DesignTokens.Entry.ringStroke, lineCap: .round))
            .rotationEffect(.degrees(-90))
            .opacity(to > from ? 1 : 0)
    }

    /// Plain words over the coral arc: the arc carries the alarm, the label stays readable on
    /// the forest (coral text there falls under 4.5:1).
    private var centreLabel: String {
        isOverrun ? AppLocale.string("Il manque") : AppLocale.string("Disponible")
    }

    private var centre: some View {
        VStack(spacing: DesignTokens.Spacing.xxs) {
            Text(centreLabel)
                .font(PulpeTypography.detailLabel)
                .foregroundStyle(Color.heroInk.opacity(DesignTokens.Opacity.overlay))
            Text(available.magnitude.asAmount(for: currency))
                .font(PulpeTypography.ringAmount)
                .foregroundStyle(Color.heroInk)
                .contentTransition(.numericText())
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.floor)
            Text(subtitle ?? currency.rawValue)
                .font(PulpeTypography.caption)
                .foregroundStyle(Color.heroInkSecondary)
        }
        .padding(.horizontal, DesignTokens.Spacing.xxl)
    }
}

/// The top of the charges, savings and preview steps: the month's hero as the budget will show it
/// (V2 « Onboarding · Charges »), the figure left to spend highlighted, its label, then the two-tone
/// gauge. Charges past the income turn it to the short month's ochre figure under « À combler ».
struct OnboardingBudgetZone: View {
    let state: OnboardingState
    /// Written by hand over the figure (« chaque mois » on the preview).
    var note: String?

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    private var available: Decimal { state.availableToSpend }
    private var isShort: Bool { available.isNegativeAtCent }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            figure
            Text(isShort ? "À combler" : "Disponible à dépenser")
                .font(PulpeTypography.subheadline)
                .foregroundStyle(Color.textSecondary)
            AvailableSplit(
                expenses: state.totalCharges,
                savings: state.totalSavings,
                available: available,
                currency: state.currency,
                expensesLabel: AppLocale.string("Charges")
            )
        }
        .padding(.horizontal, DesignTokens.Spacing.xs)
        .frame(maxWidth: .infinity, alignment: .leading)
        .animation(DesignTokens.Animation.smoothEaseInOut, value: available)
    }

    /// Same placement as the month's note: leaning over the figure's top right, on its own line
    /// at accessibility sizes where the figure fills the row.
    @ViewBuilder
    private var figure: some View {
        let amount = HeroAmount(
            amount: available,
            currency: state.currency,
            isHighlighted: true,
            accessibilityIdentifier: "onboardingHeroAmount"
        )
        if let note, !isShort {
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .trailing, spacing: DesignTokens.Spacing.xs) {
                    HandNote(text: note)
                    amount
                }
            } else {
                amount
                    .overlay(alignment: .topTrailing) {
                        HandNote(text: note, showsArrow: true)
                            .padding(.trailing, DesignTokens.HandMarks.noteTrailingInset)
                            .offset(y: -DesignTokens.HandMarks.noteLift)
                    }
            }
        } else {
            amount
        }
    }
}
