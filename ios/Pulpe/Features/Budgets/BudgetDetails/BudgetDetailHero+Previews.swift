import SwiftUI

// MARK: - Preview

#Preview("Budget Detail Hero — Flat") {
    ScrollView {
        VStack(spacing: DesignTokens.Spacing.xxl) {
            // In the plan, two forecasts overrun
            BudgetDetailHero(
                metrics: .init(
                    totalIncome: 7500,
                    totalExpenses: 3440,
                    totalSavings: 600,
                    available: 7500,
                    endingBalance: 4060,
                    remaining: 4060,
                    rollover: 0
                ),
                overrun: 108.70,
                note: "pour 21 jours"
            )

            // Tight: 80-100% used
            BudgetDetailHero(
                metrics: .init(
                    totalIncome: 4300,
                    totalExpenses: 3800,
                    totalSavings: 200,
                    available: 4300,
                    endingBalance: 500,
                    remaining: 500,
                    rollover: 0
                )
            )

            // Short month
            BudgetDetailHero(
                metrics: .init(
                    totalIncome: 4121,
                    totalExpenses: 5351,
                    totalSavings: 0,
                    available: 4121,
                    endingBalance: -1230,
                    remaining: -1230,
                    rollover: 0
                ),
                onCover: {}
            )
        }
        .padding(DesignTokens.Spacing.lg)
    }
    .pulpeBackground()
    .environment(UserSettingsStore())
}
