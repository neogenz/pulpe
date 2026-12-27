import Foundation
@testable import Pulpe
import Testing

@Suite("GoalProjectionSeries Tests")
struct GoalProjectionSeriesTests {
    @Test("drops the start tick when it would collide with the current month")
    func dropsCrowdedStartTick() {
        let ticks = GoalProjectionSeries.ticks(for: makeMonths(count: 20), currentIndex: 2)

        #expect(ticks.map(\.index) == [2, 19])
    }

    @Test("keeps start, current, and end ticks when they are sufficiently spaced")
    func keepsSpacedTicks() {
        let ticks = GoalProjectionSeries.ticks(for: makeMonths(count: 20), currentIndex: 8)

        #expect(ticks.map(\.index) == [0, 8, 19])
    }

    /// The deadline is the only landmark the drawing owes the reader: whatever the
    /// horizon, the last month must always earn a tick.
    @Test("the deadline month always carries a tick", arguments: [2, 3, 24])
    func alwaysTicksTheDeadlineMonth(monthCount: Int) {
        let ticks = GoalProjectionSeries.ticks(for: makeMonths(count: monthCount), currentIndex: 1)

        #expect(ticks.last?.index == monthCount - 1)
    }

    @Test("simulation projection keeps the confirmed anchor and draft endpoint")
    func simulationProjectionAnchorsAndMatchesEndpoint() throws {
        let draft = try SavingsPlanCalculator.simulate(
            timeline: makeSimulatableTimeline(withdrawalOnThirdMonth: 0),
            targetAmount: 2_000,
            globalMonthlyAmount: 750
        )

        let series = GoalProjectionSeries.simulation(
            from: draft,
            targetAmount: 2_000,
            confirmedAmount: 500
        )

        #expect(series.projection.first?.value == 500)
        #expect(series.projection.last?.value == NSDecimalNumber(decimal: draft.simulatedFinal).doubleValue)
    }

    /// `simulatedCumulative` already nets the retraits out, and it is the very figure
    /// each editable row prints — the curve must not derive a second one.
    /// 500 confirmés, puis +500/mois avec un retrait de 1 500 sur le troisième mois :
    /// 500 → 0 → 500. En sommant les seules contributions on lisait 500 → 1 500 → 500.
    @Test("simulation projection follows the calculator down through a retrait")
    func simulationProjection_followsTheCalculatorThroughAWithdrawal() throws {
        let draft = try SavingsPlanCalculator.simulate(
            timeline: makeSimulatableTimeline(withdrawalOnThirdMonth: 1_500),
            targetAmount: 2_000,
            globalMonthlyAmount: 500
        )

        let series = GoalProjectionSeries.simulation(
            from: draft,
            targetAmount: 2_000,
            confirmedAmount: 500
        )

        #expect(draft.months.map(\.simulatedCumulative) == [500, 1_000, 0, 500])
        #expect(series.projection.map(\.value) == [500, 0, 500])
    }

    // MARK: - Vertical domain

    private func makeSeries(values: [Double], target: Double?) -> GoalProjectionSeries {
        GoalProjectionSeries(
            confirmed: values.enumerated().map { .init(index: $0.offset, value: $0.element) },
            projection: [],
            target: target,
            ticks: []
        )
    }

    @Test("a positive curve keeps the axis on zero — épargne reads from nothing")
    func valueDomain_floorsOnZero() {
        let domain = makeSeries(values: [400, 1_200], target: 3_000).valueDomain

        #expect(domain.lowerBound == 0)
        #expect(domain.upperBound == 3_240)
    }

    /// Le serveur ne clampe jamais un solde à 0 : un négatif signale une
    /// incohérence à diagnostiquer. Un plancher figé à 0 l'écrasait contre l'axe,
    /// où il se lisait « zéro » — exactement ce que le négatif est là pour dire.
    @Test("a negative balance digs below the axis instead of flattening on it")
    func valueDomain_digsForANegativeBalance() {
        let domain = makeSeries(values: [200, -500], target: 3_000).valueDomain

        #expect(domain.lowerBound == -780)
        #expect(domain.upperBound == 3_280)
    }

    @Test("an empty series still spans a positive range — Charts crashes on a flat domain")
    func valueDomain_neverCollapses() {
        let domain = makeSeries(values: [], target: nil).valueDomain

        #expect(domain.lowerBound < domain.upperBound)
    }

    /// Un mois passé pointé à 500, puis trois mois ouverts (`isProvisionable`, sans
    /// quoi `isContributivePlanMonth` les écarterait de la simulation), le troisième
    /// portant un retrait annoncé côté budget — pas piloté par le plan, sinon le
    /// montant global le REMPLACE au lieu de s'y ajouter et rien n'est retranché.
    private func makeSimulatableTimeline(withdrawalOnThirdMonth: Decimal) -> [SavingsGoalPlanMonth] {
        (0..<4).map { offset in
            let withdrawal: Decimal = offset == 2 ? withdrawalOnThirdMonth : 0
            return SavingsGoalPlanMonth(
                month: offset + 1,
                year: 2099,
                state: offset == 0 ? .past : (offset == 1 ? .current : .future),
                isLocked: offset == 0,
                isProvisionable: offset > 0,
                plannedAmount: 500,
                confirmedAmount: offset == 0 ? 500 : 0,
                remainingPlannedWithdrawalAmount: withdrawal,
                plannedCumulative: Decimal(500 * (offset + 1)),
                confirmedCumulative: 500,
                lines: []
            )
        }
    }

    private func makeMonths(count: Int) -> [SavingsGoalPlanMonth] {
        (0..<count).map { offset in
            let monthIndex = 4 + offset
            let year = 2026 + (monthIndex - 1) / 12
            let month = (monthIndex - 1) % 12 + 1
            return SavingsGoalPlanMonth(
                month: month,
                year: year,
                state: offset == 2 ? .current : .future,
                isLocked: false,
                plannedAmount: 500,
                confirmedAmount: 0,
                plannedCumulative: 500,
                confirmedCumulative: 0,
                lines: []
            )
        }
    }
}
