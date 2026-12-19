import SwiftUI

/// The amount a sheet asks for, typed as the hero figure (V2 `hero-num`): Poppins 800 52pt in
/// ink, a green caret while focused, the currency as a suffix, a caption under it.
/// A hidden TextField takes the keyboard input; the visible figure animates its digits.
struct HeroAmountField<Field: Hashable>: View {
    @Binding var amount: Decimal?
    @Binding var amountText: String
    var focus: FocusState<Field?>.Binding
    var field: Field
    /// Caption under the figure while it is empty ("Quel montant ?").
    var hint: String?
    var currency: SupportedCurrency = .chf
    /// Caption under the figure once it holds an amount ("prévus en novembre · avant 600").
    var caption: String?
    /// What VoiceOver calls the field.
    var label = AppLocale.string("Montant")
    /// A sheet's centred figure, or a page's figure at the size of the month's (V2 `.m-num.m-xl`),
    /// set at the page's leading edge (« Onboarding · Revenus »).
    var size: Size = .sheet

    enum Size { case sheet, page }

    private var isPage: Bool { size == .page }
    private var figureFont: Font { isPage ? PulpeTypography.monthHeroUnits : PulpeTypography.heroAmount }
    private var figureTracking: CGFloat {
        isPage ? DesignTokens.HeroAmount.unitsTracking : DesignTokens.Tracking.heroV2
    }
    private var caretHeight: CGFloat {
        isPage ? DesignTokens.Control.pageCaretHeight : DesignTokens.Control.heroCaretHeight
    }
    private var currencyFont: Font { isPage ? PulpeTypography.monthHeroCurrency : PulpeTypography.heroCurrencySuffix }
    private var currencyGap: CGFloat { isPage ? DesignTokens.HeroAmount.currencyGap : DesignTokens.Spacing.xs }

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @ScaledMetric(relativeTo: .largeTitle) private var pageUnitsSize = DesignTokens.HeroAmount.unitsSize

    private var hasAmount: Bool { (amount ?? 0) > 0 }

    private var centsFont: Font { isPage ? PulpeTypography.monthHeroCents : PulpeTypography.heroAmountCents }

    /// Written like every figure of the app (« 1’440 », « 18.60 »), the cents a little over half the size.
    private var figure: Text {
        guard let amount, amount > 0 else {
            return Text(verbatim: "0.00").font(figureFont).tracking(figureTracking)
        }
        let parts = HeroAmount.parts(of: amount, currency: currency)
        let units = Text(verbatim: parts.units).font(figureFont).tracking(figureTracking)
        guard let cents = parts.cents else { return units }
        return units + Text(verbatim: cents).font(centsFont).tracking(DesignTokens.HeroAmount.centsTracking)
    }

    private var isFieldFocused: Bool {
        focus.wrappedValue == field
    }

    private var figureRow: some View {
        HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.none) {
            figure
                .foregroundStyle(hasAmount ? Color.textPrimary : Color.textTertiary)
                .contentTransition(.numericText())
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.floor)

            Rectangle()
                .fill(Color.pulpePrimary)
                .frame(width: DesignTokens.BorderWidth.thick, height: caretHeight)
                .padding(.leading, DesignTokens.Spacing.xxs)
                .alignmentGuide(.firstTextBaseline) { $0[.bottom] - DesignTokens.Control.heroCaretDescent }
                .opacity(isFieldFocused ? 1 : 0)
                .accessibilityHidden(true)

            // The figure's digit transition can briefly offer the symbol less room than it needs: it never wraps.
            Text(currency.symbol)
                .font(currencyFont)
                .foregroundStyle(Color.textSecondary)
                .fixedSize()
                .padding(.leading, currencyGap)
        }
        // The page figure sits as close to its neighbours as the month's figure does.
        .padding(.vertical, isPage ? -pageUnitsSize * DesignTokens.HeroAmount.lineBoxTrim : DesignTokens.Spacing.none)
    }

    var body: some View {
        VStack(alignment: isPage ? .leading : .center, spacing: DesignTokens.Spacing.xs) {
            ZStack(alignment: isPage ? .leading : .center) {
                TextField("", text: $amountText)
                    .keyboardType(.decimalPad)
                    .focused(focus, equals: field)
                    .opacity(0)
                    .frame(width: 0, height: 0)
                    .onChange(of: amountText) { _, newValue in
                        amount = newValue.parsedAsAmount
                    }

                figureRow
                .animation(reduceMotion ? nil : .snappy(duration: DesignTokens.Animation.fast), value: amount)
            }

            if let hint, !hasAmount {
                Text(hint)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textTertiary)
                    .transition(.opacity)
            } else if let caption, hasAmount {
                Text(caption)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .monospacedDigit()
                    .sensitiveAmount()
            }
        }
        .frame(maxWidth: .infinity, alignment: isPage ? .leading : .center)
        .padding(.vertical, isPage ? DesignTokens.Spacing.none : DesignTokens.Spacing.sm)
        .contentShape(Rectangle())
        // Same pattern as `FormTextField`: tap anywhere to focus the amount field.
        .onTapGesture { focus.wrappedValue = field }
        .accessibilityElement(children: .ignore)
        .accessibilityAddTraits(.isButton)
        .accessibilityLabel(label)
        .accessibilityValue(
            hasAmount
                ? ["\((amount ?? 0).asAmount(for: currency)) \(currency.symbol)", caption]
                    .compactMap(\.self).joined(separator: ", ")
                : (hint ?? "")
        )
        .animation(reduceMotion ? nil : DesignTokens.Animation.smoothEaseInOut, value: hasAmount)
    }
}

private enum HeroAmountFieldPreviewField: Hashable {
    case amount
}

#Preview {
    @Previewable @State var amount: Decimal?
    @Previewable @State var amountText = ""
    @Previewable @FocusState var focusedField: HeroAmountFieldPreviewField?

    HeroAmountField(
        amount: $amount,
        amountText: $amountText,
        focus: $focusedField,
        field: .amount,
        hint: "Quel montant ?"
    )
}
