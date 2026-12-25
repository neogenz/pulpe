import Foundation
@testable import Pulpe
import Testing

/// An open month that already holds pointed savings: « Réajuster la suite » asks the others only
/// for what is still missing. Same figures as `savings-goal-plan.spec.ts`.
@Suite("SavingsPlanCalculator.held months")
struct SavingsPlanHeldMonthTests {
    private func goalMonths(holding held: [Decimal], planned: Decimal = 200) -> [SavingsGoalPlanMonth] {
        held.enumerated().map { index, confirmed in
            planMonth(index + 1, planned: planned, confirmed: confirmed)
        }
    }

    private func planMonth(
        _ month: Int, planned: Decimal = 200, confirmed: Decimal = 0, hasLine: Bool = true
    ) -> SavingsGoalPlanMonth {
        SavingsGoalPlanMonth(
            month: month, year: 2027, state: .future, isLocked: false,
            plannedAmount: planned, confirmedAmount: confirmed, plannedCumulative: 0, confirmedCumulative: 0,
            lines: hasLine ? [
                SavingsGoalPlanLine(
                    budgetLineId: "2027-\(month)", amount: planned, checkedAt: nil, isManuallyAdjusted: false
                ),
            ] : []
        )
    }

    private func finalAmount(
        _ timeline: [SavingsGoalPlanMonth], _ adjustments: [SavingsPlanCalculator.Adjustment]
    ) throws -> Decimal {
        try SavingsPlanCalculator.simulate(timeline: timeline, targetAmount: 1_200, adjustments: adjustments)
            .simulatedFinal
    }

    @Test("asks the other months only for what is still missing")
    func redistribute_countsWhatAnOpenMonthHolds() throws {
        let months = goalMonths(holding: [1_000, 0, 0])
        let result = SavingsPlanCalculator.redistributeRemainingEffort(timeline: months, targetAmount: 1_200)

        #expect(result.perRemainingMonth == 100)
        #expect(result.adjustments.map(\.amount) == [200, 100, 100])
        #expect(try finalAmount(months, result.adjustments) == 1_200)
    }

    @Test("drops what such a month had planned beyond what it holds")
    func redistribute_dropsTheUselessForecast() throws {
        // The server adds cents as floats: 999.8 + 0.3 comes back as 1000.0999999999999.
        let held = try #require(Decimal(string: "1000.0999999999999"))
        let months = goalMonths(holding: [held, 0, 0], planned: 1_500)
        let result = SavingsPlanCalculator.redistributeRemainingEffort(timeline: months, targetAmount: 1_200)

        #expect(result.adjustments.map { "\($0.amount)" } == ["1000.1", "99.95", "99.95"])
        #expect(try finalAmount(months, result.adjustments) == 1_200)
    }

    @Test("counts what a pinned month holds, even pinned below it")
    func redistribute_countsWhatAPinnedMonthHolds() throws {
        let months = goalMonths(holding: [1_000, 0, 0])
        let pin = SavingsPlanCalculator.Adjustment(month: 1, year: 2027, amount: 50)
        let result = SavingsPlanCalculator.redistributeRemainingEffort(
            timeline: months, targetAmount: 1_200, pinnedAdjustments: [pin]
        )

        #expect(result.adjustments.map(\.amount) == [100, 100])
        #expect(try finalAmount(months, [pin] + result.adjustments) == 1_200)
    }

    struct Case: Sendable {
        let held: [String]
        let target: String
        let share: String
        let amounts: [String]
    }

    private func decimals(_ texts: [String]) throws -> [Decimal] {
        try texts.map { try #require(Decimal(string: $0)) }
    }

    @Test("lands on the target whatever the months already hold", arguments: [
        Case(held: ["300", "0", "0"], target: "1200", share: "400", amounts: ["400", "400", "400"]),
        Case(held: ["400", "0", "0"], target: "1200", share: "400", amounts: ["200", "400", "400"]),
        // The second month holds its share only once the first has left the split.
        Case(held: ["1000", "150", "0"], target: "1200", share: "50", amounts: ["200", "150", "50"]),
        Case(held: ["700", "400", "0"], target: "1200", share: "100", amounts: ["200", "200", "100"]),
        Case(held: ["500", "300", "0", "0"], target: "1000", share: "100", amounts: ["200", "200", "100", "100"]),
        Case(held: ["33.34", "0", "0"], target: "100", share: "33.33", amounts: ["33.34", "33.33", "33.33"]),
        Case(held: ["0", "33.35", "0"], target: "100", share: "33.33", amounts: ["33.33", "33.35", "33.32"]),
        Case(held: ["0.1", "1000.05", "0.2"], target: "1200", share: "99.98", amounts: ["99.98", "200", "99.97"]),
    ])
    func redistribute_landsOnTheTarget(example: Case) throws {
        let months = goalMonths(holding: try decimals(example.held))
        let target = try #require(Decimal(string: example.target))
        let result = SavingsPlanCalculator.redistributeRemainingEffort(timeline: months, targetAmount: target)

        #expect(result.perRemainingMonth == Decimal(string: example.share))
        #expect(result.adjustments.map(\.amount) == (try decimals(example.amounts)))
        #expect(try finalAmount(months, result.adjustments) == target)
    }

    /// The server adds cents as floats: 16.9 + 33.8 comes back as 50.699999999999996.
    @Test("leaves a month that holds its share to the cent", arguments: [
        Case(held: ["10.2", "0", "0", "0", "0", "0"], target: "61.2", share: "10.2", amounts: []),
        Case(held: ["50.699999999999996", "0", "0"], target: "152.1", share: "50.7", amounts: []),
    ])
    func redistribute_leavesAMonthHoldingItsShare(example: Case) throws {
        let months = goalMonths(holding: try decimals(example.held), planned: 5)
        let result = SavingsPlanCalculator.redistributeRemainingEffort(
            timeline: months, targetAmount: Decimal(string: example.target)
        )

        let share = try #require(Decimal(string: example.share))
        #expect(result.adjustments.map(\.amount) == [5] + example.held.dropFirst().map { _ in share })
    }

    @Test("does not count a month as changed when its forecast is what it holds")
    func redistribute_leavesAForecastAlreadyHeld() throws {
        // 10.1 + 250.3 comes back from the server as 260.40000000000003.
        let held = try #require(Decimal(string: "260.40000000000003"))
        let months = goalMonths(holding: [held, 0, 0], planned: held)
        let result = SavingsPlanCalculator.redistributeRemainingEffort(timeline: months, targetAmount: 300)
        let simulated = try SavingsPlanCalculator.simulate(
            timeline: months, targetAmount: 300, adjustments: result.adjustments
        )

        #expect(simulated.months.map(\.isAdjusted) == [false, true, true])
    }

    @Test("asks for nothing more once the open months cover the target", arguments: [
        (["900", "400", "0"], ["200", "200", "0"]),
        (Array(repeating: "200.2", count: 6), Array(repeating: "200", count: 6)),
    ])
    func redistribute_asksNothingOnceCovered(held: [String], amounts: [String]) throws {
        let result = SavingsPlanCalculator.redistributeRemainingEffort(
            timeline: goalMonths(holding: try decimals(held)), targetAmount: 1_200
        )

        #expect(result.perRemainingMonth == 0)
        #expect(result.adjustments.map(\.amount) == (try decimals(amounts)))
    }

    @Test("still gives the monthly amount when a month can receive nothing")
    func redistribute_givesTheAmountWithAnUnavailableMonth() {
        let result = SavingsPlanCalculator.redistributeRemainingEffort(
            timeline: goalMonths(holding: [1_000, 0, 0]) + [planMonth(4, planned: 0, hasLine: false)],
            targetAmount: 1_200
        )

        #expect(result.adjustments.isEmpty)
        #expect(result.perRemainingMonth == 100)
        #expect(result.isDistributable == false)
    }
}
