import SwiftUI

/// Budget month hero (V2 `Budget-mois`), flat on the paper: a note on the time left, the figure
/// left to spend, to the cent and highlighted, its label beside « Le calcul », then the two-tone
/// gauge and its one-line legend.
///
/// A month whose figure is negative (V2 `Budget-mois · à combler`) writes it in ochre with its
/// minus, without highlight or note, under « À combler », and offers to cover it from savings.
struct BudgetDetailHero: View {
    let metrics: BudgetFormulas.Metrics
    /// Expenses already beyond their forecast: the end of the gauge's ink turns ochre.
    var overrun: Decimal = 0
    /// « pour 21 jours », « dans 22 jours »; nil on a past month.
    var note: String?
    /// The month has not started: its figure is a projection.
    var isUpcoming = false
    var onTapCalculation: () -> Void = {}
    /// Offers to cover a short month from savings; nil hides the button.
    var onCover: (() -> Void)?

    @Environment(UserSettingsStore.self) private var userSettingsStore
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var tapTrigger = false

    private var currency: SupportedCurrency { userSettingsStore.currency }
    private var isShort: Bool { metrics.remaining.isNegativeAtCent }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            figure
            captionRow
            // Savings are counted inside `totalExpenses`: the expense part is what is left of it.
            AvailableSplit(
                expenses: metrics.totalExpenses - metrics.totalSavings,
                savings: metrics.totalSavings,
                available: metrics.remaining,
                currency: currency,
                overrun: overrun
            )
            if let onCover, isShort {
                // Full width like the board; the small style alone hugs its label.
                Button(action: onCover) {
                    Text(AppLocale.string("Couvrir avec mon épargne")).frame(maxWidth: .infinity)
                }
                .secondaryButtonStyle(size: .small)
                    .padding(.top, DesignTokens.Spacing.xxs)
                    .accessibilityIdentifier("budgetCoverWithSavingsButton")
            }
        }
        .padding(.horizontal, DesignTokens.Spacing.xs)
        .frame(maxWidth: .infinity, alignment: .leading)
        .animation(DesignTokens.Animation.smoothEaseInOut, value: metrics)
    }

    /// The note leans over the page's top margin, its arrow beside the figure. At accessibility
    /// sizes the figure fills the row, so the note takes a line of its own and loses its arrow.
    @ViewBuilder
    private var figure: some View {
        let amount = HeroAmount(
            amount: metrics.remaining,
            currency: currency,
            isHighlighted: true,
            accessibilityIdentifier: "budgetDetailHeroAmount"
        )
        if let note, !isShort {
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

    private var caption: LocalizedStringKey {
        if isShort { return "À combler" }
        return isUpcoming ? "Disponible prévu" : "Disponible à dépenser"
    }

    /// Label and link side by side, or the link under the label at accessibility sizes, where
    /// sharing the line broke the label mid-word on a narrow screen (folded iPhone Duo).
    private var captionRow: some View {
        let stacks = dynamicTypeSize.isAccessibilitySize
        let layout = stacks
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: DesignTokens.Spacing.xs))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.md))
        return layout {
            Text(caption)
                .font(PulpeTypography.subheadline)
                .foregroundStyle(Color.textSecondary)
            if !stacks { Spacer(minLength: DesignTokens.Spacing.sm) }
            Button {
                tapTrigger.toggle()
                onTapCalculation()
            } label: {
                HStack(spacing: DesignTokens.Spacing.xxs) {
                    Text("Le calcul")
                    Image(systemName: "chevron.right").font(PulpeTypography.metricLabel)
                }
                .font(PulpeTypography.labelLarge)
                .foregroundStyle(Color.pulpePrimary)
                // 44pt hit area without growing the row (swiftui-hit-areas.md).
                .expandedTapArea()
            }
            .textLinkButtonStyle()
            .sensoryFeedback(.impact(flexibility: .soft), trigger: tapTrigger)
            .accessibilityHint("Ouvrir le détail du calcul")
            .accessibilityIdentifier("budgetCalculationLink")
        }
        .frame(minHeight: DesignTokens.TapTarget.minimum)
    }
}
