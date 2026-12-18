import Foundation

// MARK: - Overrun

/// What the month spends beyond its forecasts, for the ochre end of the hero gauge (V2
/// `Budget-mois · prévisions dépassées`). Split out to keep every BudgetDetails file ≤350 LOC.
extension BudgetDetailsProjector {
    static func makeHero(
        dataStore: BudgetDataStore,
        consumptionByLineId: [String: BudgetFormulas.Consumption]
    ) -> BudgetDetailsScreenState.HeroState {
        BudgetDetailsScreenState.HeroState(
            metrics: dataStore.metrics,
            overrun: makeOverrun(
                budgetLines: dataStore.budgetLines,
                freeTransactions: dataStore.freeTransactions,
                consumptionByLineId: consumptionByLineId
            ),
            month: dataStore.budget?.month,
            year: dataStore.budget?.year
        )
    }

    /// Each expense forecast's movements past its amount, plus the expenses filed on no forecast:
    /// both are counted in the month's expenses and neither was planned.
    static func makeOverrun(
        budgetLines: [BudgetLine],
        freeTransactions: [Transaction],
        consumptionByLineId: [String: BudgetFormulas.Consumption]
    ) -> Decimal {
        var overrun: Decimal = 0
        for line in budgetLines where line.kind == .expense && !line.isVirtualRollover {
            let allocated = consumptionByLineId[line.id]?.allocated ?? 0
            overrun += max(allocated - line.amount, 0)
        }
        for transaction in freeTransactions where transaction.kind == .expense {
            overrun += transaction.amount
        }
        return overrun
    }
}
