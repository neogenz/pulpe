import SwiftUI

/// What the bank shows for an account that holds separated money, split as the comparison does:
/// « Dont {nom} » for each held account, then « Pour ton budget », which is what saving records (PUL-388).
struct AssetBankBreakdownLines: View {
    let breakdown: AccountReconciliation.BankBreakdown
    let currency: SupportedCurrency

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        FormCard {
            ForEach(breakdown.deductions, id: \.accountId) { deduction in
                row(
                    AppLocale.string("Dont \(deduction.name)"),
                    value: (-deduction.value).asSignedInlineCurrency(currency)
                )
                FormRowDivider()
            }
            row(AppLocale.string("Pour ton budget"), value: breakdown.forBudget.asMinusSignedCurrency(currency))
        }
        .accessibilityIdentifier("assetBankBreakdown")
    }

    private func row(_ title: String, value: String) -> some View {
        let layout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: DesignTokens.Spacing.xs))
            : AnyLayout(HStackLayout(spacing: DesignTokens.Spacing.md))
        return layout {
            Text(title)
                .font(PulpeTypography.rowTitleRegular)
                .foregroundStyle(Color.textPrimary)
                .frame(maxWidth: .infinity, alignment: .leading)
            Text(verbatim: value)
                .font(PulpeTypography.rowAmount)
                .monospacedDigit()
                .foregroundStyle(Color.textPrimary)
                .sensitiveAmount()
        }
        .padding(.vertical, DesignTokens.Spacing.md)
        .frame(minHeight: DesignTokens.ListRow.formRowHeight)
        .accessibilityElement(children: .combine)
    }
}
