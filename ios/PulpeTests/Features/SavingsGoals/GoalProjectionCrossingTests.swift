import Foundation
@testable import Pulpe
import Testing

/// The landmarks of the simulator chart (V2 `Objectif-simulateur`): the ringed month and its ticks.
struct GoalProjectionCrossingTests {
    /// V2 `Objectif-simulateur`: « nov. », the ringed month in between, « juin ».
    @Test("the month the target is reached earns a tick, named without its year inside a year")
    func ticksTheCrossingMonth() {
        let ticks = GoalProjectionSeries.ticks(for: makeMonths(count: 8), currentIndex: 2, crossing: 6)

        #expect(ticks.map(\.index) == [2, 6, 7])
        let hasYear = ticks.contains { $0.label.contains("20") }
        #expect(!hasYear)
        let longPlan = GoalProjectionSeries.ticks(for: makeMonths(count: 20), currentIndex: 2)
        #expect(longPlan.last?.label.contains("2027") == true)
        let nearTheDeadline = GoalProjectionSeries.ticks(for: makeMonths(count: 20), currentIndex: 12, crossing: 17)
        #expect(nearTheDeadline.map(\.index) == [0, 12, 19])
        let crowdingTheCurrent = GoalProjectionSeries.ticks(for: makeMonths(count: 20), currentIndex: 5, crossing: 10)
        #expect(crowdingTheCurrent.map(\.index) == [0, 10, 19])
    }

    @Test("the ring sits on the first month whose balance reaches the target")
    func crossingPoint_isTheFirstMonthAtTarget() {
        let series = GoalProjectionSeries(
            confirmed: [.init(index: 0, value: 100), .init(index: 1, value: 400)],
            projection: [.init(index: 1, value: 400), .init(index: 2, value: 900), .init(index: 3, value: 1_400)],
            target: 900,
            ticks: []
        )

        #expect(series.line.map(\.index) == [0, 1, 2, 3])
        #expect(series.crossingPoint?.index == 2)
        let untargeted = GoalProjectionSeries(
            confirmed: series.confirmed, projection: series.projection, target: nil, ticks: []
        )
        #expect(untargeted.crossingPoint == nil)
    }

    /// Monthly plan months from April 2026, the third one current.
    private func makeMonths(count: Int) -> [SavingsGoalPlanMonth] {
        (0..<count).map { offset in
            let monthIndex = 4 + offset
            return SavingsGoalPlanMonth(
                month: (monthIndex - 1) % 12 + 1,
                year: 2026 + (monthIndex - 1) / 12,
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
