import SwiftUI

/// The figure a page is about (V2 `.m-num.m-xl`): units large, cents a little over half their
/// size, the currency after it in secondary ink. Highlighted when the screen marks it; a negative
/// figure reads in ochre with a true minus and is never highlighted, the ochre is the mark.
struct HeroAmount: View {
    /// The month's figure, the Home's larger one whose cents step back in secondary ink
    /// (V2 `.k1 .num`), or the smaller one of a page whose figure is settled (V2 `.big-num`).
    enum Size {
        case month
        case home
        case compact
    }

    let amount: Decimal
    let currency: SupportedCurrency
    var isHighlighted = false
    var alignment: HorizontalAlignment = .leading
    var size: Size = .month
    var accessibilityIdentifier: String?

    @Environment(\.amountsHidden) private var amountsHidden
    @ScaledMetric(relativeTo: .largeTitle) private var monthUnitsSize = DesignTokens.HeroAmount.unitsSize
    @ScaledMetric(relativeTo: .largeTitle) private var homeUnitsSize = DesignTokens.HeroAmount.homeUnitsSize
    @ScaledMetric(relativeTo: .largeTitle) private var compactUnitsSize = DesignTokens.HeroAmount.compactUnitsSize

    private typealias Tokens = DesignTokens.HeroAmount

    private var isHome: Bool { size == .home }

    private var unitsSize: CGFloat {
        switch size {
        case .month: monthUnitsSize
        case .home: homeUnitsSize
        case .compact: compactUnitsSize
        }
    }

    private var nominalUnitsSize: CGFloat {
        switch size {
        case .month: Tokens.unitsSize
        case .home: Tokens.homeUnitsSize
        case .compact: Tokens.compactUnitsSize
        }
    }

    private var unitsFont: Font {
        switch size {
        case .month: PulpeTypography.monthHeroUnits
        case .home: PulpeTypography.homeHeroUnits
        case .compact: PulpeTypography.bigAmount
        }
    }

    private var centsFont: Font {
        switch size {
        case .month: PulpeTypography.monthHeroCents
        case .home: PulpeTypography.homeHeroCents
        case .compact: PulpeTypography.bigAmountCents
        }
    }

    private var currencyFont: Font {
        switch size {
        case .month: PulpeTypography.monthHeroCurrency
        case .home: PulpeTypography.homeHeroCurrency
        case .compact: PulpeTypography.bigCurrencySuffix
        }
    }

    private var unitsTracking: CGFloat {
        switch size {
        case .month: Tokens.unitsTracking
        case .home: Tokens.homeUnitsTracking
        case .compact: Tokens.compactTracking
        }
    }

    private var centsTracking: CGFloat {
        switch size {
        case .month: Tokens.centsTracking
        case .home: Tokens.homeCentsTracking
        case .compact: Tokens.compactCentsTracking
        }
    }

    private var currencyGap: CGFloat {
        switch size {
        case .month: Tokens.currencyGap
        case .home: Tokens.homeCurrencyGap
        case .compact: Tokens.compactCurrencyGap
        }
    }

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
        HStack(alignment: .firstTextBaseline, spacing: currencyGap) {
            figure(parts)
                .textHighlight(
                    fontName: "Poppins-ExtraBold",
                    fontSize: nominalUnitsSize,
                    relativeTo: .largeTitle,
                    // Hidden amounts: the band's width would tell the number of digits.
                    isActive: isHighlighted && !isNegative && !amountsHidden
                )
            Text(verbatim: currency.symbol)
                .font(currencyFont)
                .foregroundStyle(Color.textSecondary)
                // Where a note's arrow points, whatever the number of digits.
                .alignmentGuide(.figureEnd) { $0[.trailing] }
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
            .font(unitsFont)
            .tracking(unitsTracking)
        guard let cents = parts.cents else { return units }
        let centsText = Text(verbatim: cents)
            .font(centsFont)
            .tracking(centsTracking)
        // The Home's cents step back, unless the figure is short and the ochre carries it whole.
        return units + (isHome && !isNegative ? centsText.foregroundStyle(Color.textSecondary) : centsText)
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
