import SwiftUI

/// Display row of a custom transaction during onboarding: name and amount in ink; a tap edits,
/// the × removes.
struct OnboardingTransactionRow: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let transaction: OnboardingTransaction
    let onEdit: () -> Void
    let onRemove: () -> Void
    var currency: SupportedCurrency = .chf

    var body: some View {
        let layout = dynamicTypeSize.rowLayout()
        HStack(spacing: DesignTokens.Spacing.sm) {
            Button(action: onEdit) {
                HStack(spacing: DesignTokens.Spacing.md) {
                    // Only savings are tinted (V2 « Onboarding · Épargne »); incomes and charges sit on the grey disc.
                    if transaction.type == .saving {
                        OnboardingRowIcon(
                            systemName: transaction.type.icon,
                            tint: .financialSavings,
                            background: .financialSavings.opacity(DesignTokens.Opacity.accent)
                        )
                    } else {
                        OnboardingRowIcon(systemName: transaction.type.icon)
                    }
                    layout {
                        Text(transaction.name)
                            .font(PulpeTypography.rowTitleRegular)
                            .foregroundStyle(Color.textPrimary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Text(transaction.amount.asAmount(for: currency))
                            .font(PulpeTypography.subtitleFigure)
                            .foregroundStyle(Color.textPrimary)
                            .lineLimit(1)
                            .minimumScaleFactor(DesignTokens.TextScale.floor)
                            .layoutPriority(1)
                    }
                }
                .frame(minHeight: DesignTokens.ListRow.formRowHeight)
                .contentShape(Rectangle())
            }
            .plainPressedButtonStyle()
            .accessibilityLabel("Modifier \(transaction.name)")

            Button(action: onRemove) {
                Image(systemName: "xmark")
                    .font(PulpeTypography.caption)
                    .foregroundStyle(Color.textTertiary)
            }
            .iconButtonStyle()
            .accessibilityLabel("Supprimer \(transaction.name)")
        }
    }
}
