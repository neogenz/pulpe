import SwiftUI

/// The figure a page is about (V2 `.m-num.m-xl`): units large, cents a little over half their
/// size, the currency after it in secondary ink. Highlighted when the screen marks it; a negative
/// figure reads in ochre with a true minus and is never highlighted, the ochre is the mark.
struct HeroAmount: View {
    let amount: Decimal
    let currency: SupportedCurrency
    var isHighlighted = false
    var alignment: HorizontalAlignment = .leading
    var accessibilityIdentifier: String?

    @Environment(\.amountsHidden) private var amountsHidden
    @ScaledMetric(relativeTo: .largeTitle) private var unitsSize = DesignTokens.HeroAmount.unitsSize

    /// The written figure, split where the cents begin. `cents` keeps its separator (".20").
    struct Parts: Equatable {
        let sign: String
        let units: String
        let cents: String?
    }

    static func parts(of amount: Decimal, currency: SupportedCurrency) -> Parts {
        let written = amount.absoluteValue.asAmount(for: currency)
        let sign = amount.isNegativeAtCent ? "\u{2212}" : ""
        // `asAmount` writes cents only when there are some: a separator then exactly two digits.
        let tail = written.suffix(3)
        if tail.count == 3, let separator = tail.first, separator == "." || separator == ",",
           tail.dropFirst().allSatisfy(\.isNumber) {
            return Parts(sign: sign, units: String(written.dropLast(3)), cents: String(tail))
        }
        return Parts(sign: sign, units: written, cents: nil)
    }

    private var isNegative: Bool { amount.isNegativeAtCent }

    var body: some View {
        let parts = Self.parts(of: amount, currency: currency)
        HStack(alignment: .firstTextBaseline, spacing: DesignTokens.HeroAmount.currencyGap) {
            figure(parts)
                .textHighlight(
                    fontName: "Poppins-ExtraBold",
                    fontSize: DesignTokens.HeroAmount.unitsSize,
                    relativeTo: .largeTitle,
                    // Hidden amounts: the band's width would tell the number of digits.
                    isActive: isHighlighted && !isNegative && !amountsHidden
                )
            Text(verbatim: currency.symbol)
                .font(PulpeTypography.monthHeroCurrency)
                .foregroundStyle(Color.textSecondary)
        }
        .padding(.vertical, -unitsSize * DesignTokens.HeroAmount.lineBoxTrim)
        .lineLimit(1)
        .minimumScaleFactor(DesignTokens.TextScale.floor)
        .foregroundStyle(isNegative ? Color.financialOverBudget : Color.textPrimary)
        .contentTransition(.numericText())
        .sensitiveAmount()
        .frame(maxWidth: .infinity, alignment: Alignment(horizontal: alignment, vertical: .center))
        .accessibilityElement(children: .ignore)
        // The outer element reads its own label: `.sensitiveAmount()` no longer hides the figure.
        .accessibilityLabel(amountsHidden ? AppLocale.string("Montant masqué") : amount.asMinusSignedCurrency(currency))
        .accessibilityAddTraits(.isStaticText)
        .accessibilityIdentifier(accessibilityIdentifier ?? "")
    }

    private func figure(_ parts: Parts) -> Text {
        let units = Text(verbatim: parts.sign + parts.units)
            .font(PulpeTypography.monthHeroUnits)
            .tracking(DesignTokens.HeroAmount.unitsTracking)
        guard let cents = parts.cents else { return units }
        return units + Text(verbatim: cents)
            .font(PulpeTypography.monthHeroCents)
            .tracking(DesignTokens.HeroAmount.centsTracking)
    }
}

#Preview {
    VStack(alignment: .leading, spacing: DesignTokens.Spacing.xl) {
        HeroAmount(amount: 1357.20, currency: .chf, isHighlighted: true)
        HeroAmount(amount: -71.50, currency: .chf, isHighlighted: true)
        HeroAmount(amount: 2345, currency: .eur, isHighlighted: true)
    }
    .padding()
    .background(Color.appBackground)
}
