import SwiftUI

/// The three count tiles at the top of « Supprimer l'objectif ».
extension GoalDeletionSheet {
    func summary(_ summary: SavingsGoalDeletionSummary) -> some View {
        // An empty tile says what it counts instead of an amount (V2 board): « prévision », « aucun ».
        let forecast = AppLocale.string("prévision")
        let tiles = [
            (AppLocale.string("Mois Type"), summary.templateLineCount, summary.templateLineTotal, forecast),
            (AppLocale.string("Budgets"), summary.budgetLineCount, summary.budgetLineTotal, forecast),
            (
                AppLocale.string("Mouvements"), summary.transactionCount, summary.transactionTotal,
                AppLocale.string("aucun")
            )
        ]
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: DesignTokens.Spacing.sm) {
                ForEach(tiles, id: \.0) { summaryCard(label: $0.0, count: $0.1, amount: $0.2, zero: $0.3) }
            }
            VStack(spacing: DesignTokens.Spacing.sm) {
                ForEach(tiles, id: \.0) { summaryCard(label: $0.0, count: $0.1, amount: $0.2, zero: $0.3) }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Résumé de l'impact")
    }

    private func summaryCard(label: String, count: Int, amount: Decimal, zero: String) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            Text(label)
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
                .lineLimit(2)
            Text(String(count))
                .font(PulpeTypography.statAmount)
                .foregroundStyle(Color.textPrimary)
            Text(count == 0 ? zero : amount.asAmount(for: currency))
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
                .monospacedDigit()
                .sensitiveAmount()
        }
        .padding(DesignTokens.Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .pulpeCardBackground(cornerRadius: DesignTokens.CornerRadius.card)
    }
}
