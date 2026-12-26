import SwiftUI

/// One line of a formula card (V2 `frow`): a name, an optional caption under it, the figure on
/// the trailing edge. The total line closes the card in bold. Used by « Le calcul » and the
/// month's « Bilan », whose cards both add up to the figure shown above them.
struct FormulaRow: View {
    let title: String
    var caption: String?
    var captionCarriesAmount = true
    let amount: String
    var tint: Color = .textPrimary
    var isTotal = false

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        let layout = dynamicTypeSize.rowLayout()
        layout {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                Text(title)
                    .font(isTotal ? PulpeTypography.rowTitle : PulpeTypography.rowTitleRegular)
                    .foregroundStyle(Color.textPrimary)
                if let caption {
                    Text(caption)
                        .font(PulpeTypography.captionRegular)
                        .foregroundStyle(Color.textSecondary)
                        .sensitiveAmount(captionCarriesAmount)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)

            Text(verbatim: amount)
                .font(isTotal ? PulpeTypography.totalAmount : PulpeTypography.rowAmount)
                .foregroundStyle(tint)
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.floor)
                .layoutPriority(1)
                .sensitiveAmount()
        }
        .padding(.vertical, DesignTokens.Spacing.sm)
        .frame(minHeight: DesignTokens.ListRow.formRowHeight)
        .accessibilityElement(children: .combine)
    }
}

extension Decimal {
    /// "+6'200" / "−4'197.50" / "0": a line of a formula, signed by its own value and
    /// written without the unit the figure above already carries.
    func asFormulaAmount(for currency: SupportedCurrency) -> String {
        let magnitude = absoluteValue.asAmount(for: currency)
        if rounded(2) > 0 { return "+\(magnitude)" }
        if rounded(2) < 0 { return "\u{2212}\(magnitude)" }
        return magnitude
    }
}
