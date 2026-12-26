import Foundation
@testable import Pulpe
import Testing

@Suite("Goal facts beside the budget")
struct GoalListFactsTests {
    private func goal(_ status: SavingsGoalStatus = .active, targetDate: String? = "2027-06-15") -> SavingsGoal {
        SavingsGoal(
            id: "g1", userId: nil, name: "Japon", targetAmount: 3000, targetDate: targetDate, status: status,
            createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
        )
    }

    private func month(
        _ month: Int, _ state: SavingsPlanMonthState, linked: Bool, isLocked: Bool? = nil, isEligible: Bool = true
    ) -> SavingsGoalPlanMonth {
        SavingsGoalPlanMonth(
            month: month, year: 2027, state: state, isLocked: isLocked ?? (state == .past),
            isContributionEligible: isEligible, plannedAmount: 0, confirmedAmount: 0,
            plannedCumulative: 0, confirmedCumulative: 0,
            lines: linked
                ? [.init(budgetLineId: "l\(month)", amount: 300, checkedAt: nil, isManuallyAdjusted: false)] : []
        )
    }

    private func progress(
        isOverdue: Bool = false, suggestCompletion: Bool = false, confirmed: Decimal = 0,
        months: [SavingsGoalPlanMonth] = []
    ) -> SavingsGoalProgress {
        SavingsGoalProgress(
            goalId: "g1", status: .active, startDate: nil, targetAmount: 3000, targetDate: nil,
            plannedCumulative: 0, plannedProjection: 0, confirmed: confirmed, initialAmount: 0, achievementPercent: 0,
            monthsElapsed: 0, monthsRemaining: 0, isOverdue: isOverdue, pace: 0, confirmedPace: 0, required: nil,
            projected: nil, paceStatus: nil, suggestCompletion: suggestCompletion, linkedLineCount: 0,
            originalTargetAmount: nil, originalCurrency: nil, targetCurrency: nil, exchangeRate: nil, months: months
        )
    }

    @Test func theTotalWaitsForEveryGoal() {
        let goals = ["a", "b"].map {
            SavingsGoal(
                id: $0, userId: nil, name: $0, targetAmount: 3000, targetDate: nil, status: .active,
                createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
            )
        }
        let read = ["a": progress(confirmed: 400), "b": progress(confirmed: 0)]
        let total = { SavingsGoalsListView.savedTotal(of: goals, progressById: $0) }
        #expect(total(read) == 400)
        #expect(total(["a": progress(confirmed: 400)]) == nil)
        #expect(total([:]) == nil)
        // One left over from a goal since deleted.
        #expect(total(read.merging(["gone": progress(confirmed: 900)]) { first, _ in first }) == 400)
    }

    @Test func aGoalNotInProgressWearsItsStateOnly() {
        let paused = SavingsGoalRowFact(goal: goal(.paused), progress: progress(isOverdue: true))
        #expect(paused.chip == "En pause")
        #expect(paused.deadline == nil)
        #expect(SavingsGoalRowFact(goal: goal(.completed), progress: nil).chip == "Atteint")
    }

    @Test func aReachedTargetComesBeforeAPassedDeadline() {
        let reached = SavingsGoalRowFact(goal: goal(), progress: progress(isOverdue: true, suggestCompletion: true))
        #expect(reached.chip == "Cible atteinte")
        #expect(reached.text == "à confirmer")
        let late = SavingsGoalRowFact(goal: goal(), progress: progress(isOverdue: true))
        #expect(late.chip == "Échéance passée")
        #expect(late.text == "juin")
    }

    @Test func aGoalInProgressCountsOnlyTheMonthsAheadLeftToPlan() {
        let months = [
            month(1, .past, linked: false), month(2, .current, linked: false),
            month(3, .future, linked: true), month(4, .future, linked: false),
        ]
        let fact = SavingsGoalRowFact(goal: goal(), progress: progress(months: months))
        #expect(fact.chip == nil)
        #expect(fact.deadline == "Juin 2027")
        #expect(fact.toPlan == "2 mois à planifier")
        #expect(SavingsGoalRowFact(goal: goal(targetDate: nil), progress: progress()).toPlan == nil)
    }

    /// A month missed last autumn, or one before the goal starts, can no longer hold a prévision.
    @Test func aMissedMonthAndOneOutsideThePlanAreNotLeftToPlan() {
        let missed = [
            month(9, .past, linked: true), month(10, .gap, linked: false, isLocked: true),
            month(12, .current, linked: true),
        ]
        let toCome = [
            month(1, .current, linked: false, isEligible: false), month(2, .gap, linked: false, isEligible: false),
            month(3, .future, linked: true),
        ]
        for months in [missed, toCome] {
            #expect(SavingsGoalRowFact(goal: goal(), progress: progress(months: months)).toPlan == nil)
        }
    }

    @Test func aMonthWithoutBudgetTakesTheTemplateBalance() {
        let availability = GoalMonthAvailability(
            budgets: [TestDataFactory.createBudgetSparse(month: 3, year: 2027, remaining: 420)], templateBalance: 900
        )
        #expect(availability.available(month: 3, year: 2027) == 420)
        #expect(availability.hasBudget(month: 3, year: 2027))
        #expect(availability.available(month: 3, year: 2028) == 900)
        #expect(!availability.hasBudget(month: 3, year: 2028))
    }
}
