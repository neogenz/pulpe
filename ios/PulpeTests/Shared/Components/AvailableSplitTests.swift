@testable import Pulpe
import SwiftUI
import Testing

/// The gauge's four cases, on the figures of the validated boards.
struct AvailableSplitTests {
    @Test func gauge_monthWithRoom_drawsInkForTheCommittedShareOverAGreenTrack() {
        let gauge = AvailableSplit.gauge(expenses: 4094.80, savings: 1088, available: 1357.20)

        #expect(gauge.segments.count == 1)
        #expect(abs(gauge.segments[0].fraction - 0.7925) < 0.0001)
        #expect(gauge.segments[0].color == .textPrimary)
        #expect(gauge.trackColor == .gaugeRemaining)
        #expect(gauge.engagedPercent == 79)
    }

    @Test func gauge_overrunInAPositiveMonth_turnsTheEndOfTheInkOchre() {
        let gauge = AvailableSplit.gauge(expenses: 4203.50, savings: 1088, available: 1248.50, overrun: 108.70)

        #expect(gauge.segments.count == 2)
        #expect(abs(gauge.segments[0].fraction - 0.7925) < 0.0001)
        #expect(gauge.segments[1].color == .financialOverBudget)
        #expect(abs(gauge.segments[1].fraction - 0.0166) < 0.0001)
        #expect(gauge.trackColor == .gaugeRemaining)
        #expect(gauge.engagedPercent == 81)
    }

    @Test func gauge_shortMonth_drawsAnOchreTrackAndInkForTheIncomeShare() {
        let gauge = AvailableSplit.gauge(expenses: 5523.50, savings: 1088, available: -71.50)

        #expect(gauge.segments.count == 1)
        #expect(abs(gauge.segments[0].fraction - 0.9892) < 0.0001)
        #expect(gauge.trackColor == .financialOverBudget)
        #expect(gauge.engagedPercent == 101)
    }

    @Test func gauge_shortMonthWithoutAnyIncome_drawsTheOchreTrackAlone() {
        let gauge = AvailableSplit.gauge(expenses: 0, savings: 413, available: -413)

        #expect(gauge.segments.isEmpty)
        #expect(gauge.trackColor == .financialOverBudget)
        #expect(gauge.engagedPercent == nil)
    }

    @Test func gauge_incomeAloneAndNothingCommitted_drawsNoInkSegment() {
        let gauge = AvailableSplit.gauge(expenses: 0, savings: 0, available: 1000)

        #expect(gauge.segments.isEmpty)
        #expect(gauge.trackColor == .gaugeRemaining)
    }

    @Test func gauge_withoutIncome_drawsNothingAndNamesNoShare() {
        let gauge = AvailableSplit.gauge(expenses: 0, savings: 0, available: 0)

        #expect(gauge.segments.isEmpty)
        #expect(gauge.engagedPercent == nil)
    }

    @Test func cited_savingsAtZero_leavesSavingsOutOfTheLegend() {
        #expect(AvailableSplit.cited(expenses: 2000, savings: 0) == [.expenses])
        #expect(AvailableSplit.cited(expenses: 2000, savings: 300) == [.expenses, .savings])
        #expect(AvailableSplit.cited(expenses: 0, savings: 300) == [.savings])
    }
}
