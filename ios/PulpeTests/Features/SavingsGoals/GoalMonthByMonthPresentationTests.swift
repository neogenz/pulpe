import Foundation
@testable import Pulpe
import Testing

@MainActor
struct GoalMonthByMonthPresentationTests {
    private func month(
        _ month: Int,
        _ state: SavingsPlanMonthState,
        linked: Bool,
        confirmed: Decimal = 0,
        hasBudget: Bool = true,
        year: Int = 2026,
        cumulative: Decimal? = nil,
        isLocked: Bool = false,
        isEligible: Bool = true
    ) -> SavingsGoalPlanMonth {
        SavingsGoalPlanMonth(
            month: month,
            year: year,
            state: state,
            isLocked: isLocked,
            isContributionEligible: isEligible,
            hasBudget: hasBudget,
            isProvisionable: false,
            plannedAmount: linked ? 300 : 0,
            confirmedAmount: confirmed,
            plannedCumulative: 0,
            confirmedCumulative: cumulative ?? Decimal(month) * 100,
            lines: linked
                ? [SavingsGoalPlanLine(
                    budgetLineId: "l\(month)", amount: 300, checkedAt: nil, isManuallyAdjusted: false
                )]
                : []
        )
    }

    @Test func foldsPastAndSplitsFutureIntoPlannedAndEmptyRuns() {
        let presentation = GoalMonthByMonthPresentation(
            months: [
                month(3, .past, linked: true, confirmed: 300),
                month(4, .past, linked: true, confirmed: 300),
                month(5, .current, linked: true),
                month(6, .future, linked: true),
                month(7, .future, linked: false, hasBudget: false),
                month(8, .future, linked: false, hasBudget: false),
            ],
            initialAmount: 0,
            currency: .chf
        )
        #expect(presentation.segments.map(\.kind) == [.past, .current, .planned, .empty])
        #expect(presentation.segments[0].amount == 400)
        #expect(presentation.segments[0].subtitle == AppLocale.string("\(2) mois pointés"))
        #expect(presentation.segments[3].subtitle == AppLocale.string("Pas encore de budget"))
        #expect(presentation.firstEmptyRun?.months.map(\.month) == [7, 8])
        #expect(presentation.planTitle != nil)
    }

    @Test func closedMonthsSplitIntoPointedAndEmptyRunsAndTotalWhatTheyHold() {
        let presentation = GoalMonthByMonthPresentation(
            months: [
                month(2, .past, linked: true, confirmed: 300),
                month(3, .past, linked: true, confirmed: 300),
                month(4, .past, linked: false),
                month(5, .past, linked: false),
                month(6, .current, linked: true),
            ],
            initialAmount: 0,
            currency: .chf
        )
        #expect(presentation.segments.map(\.kind) == [.past, .past, .current])
        #expect(presentation.segments[0].amount == 300)
        #expect(presentation.segments[1].amount == nil)
        #expect(presentation.segments[1].subtitle == AppLocale.string("Aucune prévision liée"))
        #expect(presentation.pastTotal == 500)
        #expect(presentation.historyTotal(isSettled: false) == 500)
        #expect(presentation.historyTotal(isSettled: true) == nil)
        // A closed run with nothing planned is history, never a run « Planifier » fills.
        #expect(presentation.planTitle == nil)
    }

    @Test func eachClosedRunShowsWhatItAddedAndTheStartingAmountStaysWithTheFirstPointedOne() {
        let segments = GoalMonthByMonthPresentation(
            months: [
                month(2, .past, linked: false, cumulative: 400),
                month(3, .past, linked: true, confirmed: 300, cumulative: 700),
                month(4, .past, linked: false, cumulative: 700),
                month(5, .past, linked: true, confirmed: 300, cumulative: 1_000),
                month(6, .past, linked: true, confirmed: 300, cumulative: 1_300),
                month(7, .current, linked: true),
            ],
            initialAmount: 400,
            currency: .chf
        ).segments.filter { $0.kind == .past }
        #expect(segments.map(\.amount) == [nil, 700, nil, 600])
        #expect(segments[1].subtitle.contains(Decimal(400).asAmount(for: .chf)))
    }

    @Test func runsAheadReadPlannedAndNameTheYearWhenItIsNotThisOne() {
        let sixMonths = GoalMonthByMonthPresentation(
            months: [month(12, .current, linked: true)] + (1...6).map { month($0, .future, linked: true, year: 2027) },
            initialAmount: 0,
            currency: .chf
        ).segments.filter { $0.kind == .planned }
        let range = GoalMonthByMonthPresentation.rangeTitle(sixMonths[0].months)
        #expect(sixMonths[0].title == "\(range) 2027")
        #expect(sixMonths[0].subtitle == AppLocale.string("\(6) mois prévus"))

        let oneMonth = GoalMonthByMonthPresentation(
            months: [
                month(11, .current, linked: true),
                month(12, .future, linked: true),
                month(1, .future, linked: false, year: 2027),
            ],
            initialAmount: 0,
            currency: .chf
        ).segments.filter { $0.kind != .current }
        #expect(oneMonth[0].title == Formatters.monthName(for: 12))
        #expect(oneMonth[0].subtitle == AppLocale.string("Prévu"))
        #expect(oneMonth[1].title == "\(Formatters.monthName(for: 1)) 2027")
    }

    @Test("a month missed in the past, or outside the plan, is not offered to plan", arguments: [false, true])
    func monthsThatCannotBePlanned(startsLater: Bool) {
        let months = startsLater
            ? [
                month(12, .current, linked: false, isEligible: false),
                month(1, .gap, linked: false, year: 2027, isEligible: false),
                month(2, .gap, linked: false, year: 2027, isEligible: false),
                month(3, .future, linked: true, year: 2027), month(4, .future, linked: true, year: 2027),
            ]
            : [
                month(9, .past, linked: true, confirmed: 300, isLocked: true),
                month(10, .gap, linked: false, isLocked: true),
                month(11, .past, linked: true, confirmed: 300, isLocked: true),
                month(12, .current, linked: true), month(1, .future, linked: true, year: 2027),
            ]
        let presentation = GoalMonthByMonthPresentation(months: months, initialAmount: 0, currency: .chf)
        let ahead = GoalUpcomingItem.items(segments: presentation.segments, planned: [], planOnly: [])

        #expect(ahead.count == 1)
        #expect(presentation.planTitle == nil)
    }

    @Test("an empty month after the deadline is not listed, nor covered by the range around it")
    func emptyMonthOutsideThePlanSplitsTheRange() {
        let months = [month(12, .current, linked: true)]
            + (1...6).map { month($0, .future, linked: true, year: 2027) }
            + [
                month(7, .gap, linked: false, year: 2027, isEligible: false),
                month(8, .future, linked: true, year: 2027, isEligible: false),
            ]
        let ahead = GoalMonthByMonthPresentation(months: months, initialAmount: 0, currency: .chf)
            .segments.filter { $0.kind != .current }

        #expect(ahead.map { $0.months.map(\.month) } == [Array(1...6), [8]])
        #expect(ahead.map(\.kind) == [.planned, .planned])
    }

    @Test func fullyPlannedGoalOffersNoPlanningCTA() {
        let presentation = GoalMonthByMonthPresentation(
            months: [month(5, .current, linked: true), month(6, .future, linked: true)],
            initialAmount: 0,
            currency: .chf
        )
        #expect(presentation.planTitle == nil)
    }

    @Test func rowFactPrefersStateChips() {
        let goal = SavingsGoal(
            id: "g", userId: "u", name: "Voiture", targetAmount: 15_000, targetDate: "2028-12-01",
            status: .paused, createdAt: Date(timeIntervalSince1970: 0), updatedAt: Date(timeIntervalSince1970: 0),
            initialAmount: nil
        )
        #expect(SavingsGoalRowFact(goal: goal, progress: nil).chip == AppLocale.string("En pause"))
    }
}
