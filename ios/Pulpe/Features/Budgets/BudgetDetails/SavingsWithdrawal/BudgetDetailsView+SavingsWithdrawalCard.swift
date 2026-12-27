import SwiftUI

// MARK: - Cover a short month with savings (PUL-292)

/// The gate of « Couvrir avec mon épargne », split out of the main view file (same precedent as
/// `BudgetDetailsView+Routing.swift`). The members read here (`projector`, `router`,
/// `userSettingsStore`) are declared non-private on the view for this reason.
extension BudgetDetailsView {
    /// Opens the withdrawal sheet on a current-or-future deficit, nil otherwise (PUL-292, CA1/CA3).
    /// The sheet offers |remaining| through its quick-fill chip rather than imposing it.
    var coverWithSavings: (() -> Void)? {
        let screenState = projector.screenState
        guard let month = screenState.hero.month, let year = screenState.hero.year else { return nil }

        let currentPeriod = BudgetPeriodCalculator.periodForDate(
            Date(),
            payDayOfMonth: userSettingsStore.payDayOfMonth
        )
        let isCurrentOrFutureMonth = BudgetPeriodCalculator.comparePeriods(
            BudgetPeriod(month: month, year: year),
            currentPeriod
        ) >= 0
        let balance = screenState.hero.metrics.remaining.rounded(2)
        guard SavingsWithdrawalGate.shouldOffer(balance: balance, isCurrentOrFutureMonth: isCurrentOrFutureMonth)
        else { return nil }

        let prefill = SavingsWithdrawalPrefill(
            budgetId: screenState.budgetId,
            anchorMonth: month,
            anchorYear: year,
            missingAmount: balance.absoluteValue
        )
        return { router.present(.savingsWithdrawal(prefill)) }
    }
}
