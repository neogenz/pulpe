import SwiftUI

extension HomeHeroCard {
    /// Where the month lands if it keeps its pace, against what the plan kept: the sentence
    /// that follows the verdict. `nil` when there is nothing to project (the period's last
    /// day) or the pace lands exactly on the plan, nor under the privacy mode: without its two
    /// figures it only repeats the verdict above.
    static func rhythmSentence(
        for trajectory: BudgetFormulas.BalanceTrajectory,
        currency: SupportedCurrency,
        amountsHidden: Bool
    ) -> String? {
        guard !amountsHidden, !projection(for: trajectory).isEmpty, let end = trajectory.periodEnd else { return nil }
        let landing = trend(for: trajectory).rounded(2)
        let planned = trajectory.plannedBalance.rounded(2)
        guard landing != planned else { return nil }
        let day = Formatters.dayMonthLabel(for: end)
        let landed = landing.asCurrency(currency)
        let expected = planned.asCurrency(currency)
        return AppLocale.string("À ce rythme, il te restera \(landed) le \(day) au lieu des \(expected) prévus.")
    }
}
