import Foundation

/// Recovery-plan derivations for the goal detail screen: who may adjust, what a repair
/// would write, and the sentence that sums it up.
extension SavingsGoalDetailView {
    /// Simulator entry (pilier C): active goal, at least one linked line, at least
    /// one open month. Hidden for PAUSED/COMPLETED (no rhythm verdict → no editing).
    func canAdjust(_ progress: SavingsGoalProgress) -> Bool {
        guard currentGoal.status == .active, progress.linkedLineCount > 0 else { return false }
        return progress.months.contains { SavingsPlanCalculator.isContributivePlanMonth($0) }
    }

    static func recoveryChanges(
        _ progress: SavingsGoalProgress
    ) -> [SavingsPlanCalculator.SimulatedMonth] {
        guard let amount = SavingsGoalDetailViewModel.recoveryAmount(progress) else { return [] }
        let repaired = progress.months.filter(\.isRepairable)
        let plan = try? SavingsPlanCalculator.simulate(
            timeline: progress.months,
            targetAmount: progress.targetAmount,
            adjustments: repaired.map { .init(month: $0.month, year: $0.year, amount: amount) },
            initialAmount: progress.initialAmount
        )
        return plan?.months.filter { month in repaired.contains { $0.id == month.id } } ?? []
    }

    /// Base `displayedProjection`, not `plannedProjection`: the sentence answers
    /// the same question as the hero and the chart endpoint, so it has to start
    /// from the same figure. `plannedProjection` never subtracts a withdrawal,
    /// so on a goal without a target amount it quoted an « après création » above
    /// what the curve reaches — two projections for one plan.
    func recoveryVerdict(_ progress: SavingsGoalProgress) -> String {
        let changes = Self.recoveryChanges(progress)
        let added = changes.reduce(Decimal.zero) { $0 + $1.simulatedAmount }
        return AppLocale.string(
            "Projection après création : \((progress.displayedProjection + added).asCurrency(currency))"
        )
    }
}
