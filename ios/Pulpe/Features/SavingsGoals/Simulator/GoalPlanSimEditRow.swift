import SwiftUI

/// One editable open-month row in the plan simulator (PUL-12+): month label +
/// running cumulative + an inline decimal field. A visible field is the only
/// affordance a non-tech parses in 3 s and is natively accessible — no drag-on-bar,
/// no steppers (`docs/SAVINGS.md` §10.1). Savings green + neutrals only.
///
/// Deliberately the same shape as `GoalPlanMonthRow`, which draws the locked
/// months of the same card: label and cumulative on the left, the amount alone on
/// the right. Two grammars in one list made the cumulative jump from column to
/// column between adjacent rows.
struct GoalPlanSimEditRow: View {
    let simMonth: SavingsPlanCalculator.SimulatedMonth
    let currency: SupportedCurrency
    @Binding var amount: Decimal

    @FocusState private var isFocused: Bool
    @ScaledMetric(relativeTo: .title3) private var amountWidth: CGFloat = 104

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.md) {
                monthDescription
                    .fixedSize(horizontal: true, vertical: false)
                Spacer(minLength: DesignTokens.Spacing.sm)
                amountEditor(width: amountWidth)
            }

            VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                monthDescription
                    .fixedSize(horizontal: false, vertical: true)
                amountEditor(width: nil)
            }
        }
        .padding(.vertical, DesignTokens.ListRow.verticalPadding)
    }

    private var monthDescription: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
            // `String(year)`: interpolating an `Int` would apply localized grouping
            // and render « Août 2 026 ».
            Text("\(Formatters.monthName(for: simMonth.month.month)) \(String(simMonth.month.year))")
                .font(PulpeTypography.labelLarge)
                .foregroundStyle(Color.textPrimary)
            Text("→ \(simMonth.simulatedCumulative.asCurrency(currency))")
                .font(PulpeTypography.labelMedium)
                .monospacedDigit()
                .foregroundStyle(Color.textTertiary)
                .sensitiveAmount()
        }
    }

    /// The amount stands bare, like every amount of the app: the green caret and the keyboard
    /// say it is being edited, and the whole row's height is its tap target.
    private func amountEditor(width: CGFloat?) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.xs) {
            TextField("", value: $amount, format: .typedAmount)
                .keyboardType(.numbersAndPunctuation)
                .multilineTextAlignment(.trailing)
                .font(PulpeTypography.amountCard)
                .monospacedDigit()
                .minimumScaleFactor(width == nil ? DesignTokens.TextScale.floor : 1)
                .tint(Color.pulpePrimary)
                .focused($isFocused)
                .frame(width: width)
                .frame(maxWidth: width == nil ? .infinity : nil)
                .frame(minHeight: DesignTokens.TapTarget.minimum)
                .accessibilityLabel(AppLocale.string("""
                    Mouvement de l’objectif, \
                    \(Formatters.monthName(for: simMonth.month.month)) \(String(simMonth.month.year))
                    """))
            Text(currency.symbol)
                .font(PulpeTypography.labelMedium)
                .foregroundStyle(Color.textSecondary)
        }
        .frame(maxWidth: width == nil ? .infinity : nil)
        .contentShape(.interaction, Rectangle())
        .onTapGesture { isFocused = true }
    }
}
