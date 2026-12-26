import Foundation
@testable import Pulpe
import Testing

/// The figures the goal pages work out from the plan: shortcuts, recovery total, resume pace, sentence.
@MainActor
struct GoalPlanFiguresTests {
    private func month(
        _ month: Int, _ year: Int, planned: Decimal = 0, confirmed: Decimal = 0, hasBudget: Bool = true,
        withdrawn: Decimal = 0, withdrawalPlanned: Decimal = 0, isEligible: Bool = true,
        state: SavingsPlanMonthState? = nil, isLocked: Bool = false, isLineOpen: Bool = false
    ) -> SavingsGoalPlanMonth {
        SavingsGoalPlanMonth(
            month: month, year: year, state: state ?? (confirmed > 0 ? .current : .gap), isLocked: isLocked,
            isContributionEligible: isEligible, hasBudget: hasBudget,
            isProvisionable: !isLocked && planned == 0 && confirmed == 0,
            plannedAmount: planned, confirmedAmount: confirmed, remainingPlannedWithdrawalAmount: withdrawalPlanned,
            planOnlyWithdrawalAmount: withdrawalPlanned, planWithdrawalConsumedAmount: withdrawn,
            plannedCumulative: 0, confirmedCumulative: 0,
            lines: planned == 0 ? [] : [
                SavingsGoalPlanLine(
                    budgetLineId: "\(year)-\(month)", amount: planned,
                    checkedAt: confirmed > 0 && !isLineOpen ? "2026-12-05T08:00:00Z" : nil, isManuallyAdjusted: false
                ),
            ]
        )
    }

    private func progress(
        target: Decimal? = 6_000, targetDate: String? = "2027-06-30", initial: Decimal = 0,
        confirmed: Decimal = 0, confirmedPace: Decimal = 0, required: Decimal? = nil,
        months: [SavingsGoalPlanMonth] = []
    ) -> SavingsGoalProgress {
        SavingsGoalProgress(
            goalId: "voyage", status: .active, startDate: "2026-08-01", targetAmount: target,
            targetDate: targetDate, plannedCumulative: 0, plannedProjection: 0, confirmed: confirmed,
            initialAmount: initial, achievementPercent: 50, monthsElapsed: 5, monthsRemaining: 7,
            isOverdue: false, pace: 0, confirmedPace: confirmedPace, required: required, projected: nil,
            paceStatus: nil, suggestCompletion: false, linkedLineCount: months.count,
            originalTargetAmount: nil, originalCurrency: nil, targetCurrency: nil, exchangeRate: nil, months: months
        )
    }

    private func months(from first: Int, planned: Decimal) -> [SavingsGoalPlanMonth] {
        (first...6).map { month($0, 2027, planned: planned) }
    }

    // MARK: - Shortcuts of « Ajuster mon plan »

    @Test("shortcuts are what reaches the target, what the plan holds and a firmer pace")
    func quickAmounts_matchTheBoard() {
        // `Objectif-simulateur`: 6'000, 3'200 already there, 500 a month from December to June.
        let plan = progress(
            initial: 3_200, required: 350, months: [month(12, 2026, planned: 500)] + months(from: 1, planned: 500)
        )
        let quick = GoalPlanSimulatorSheet.quickAmounts(for: plan)
        #expect(quick.map(\.amount) == [400, 500, 700])
        #expect(quick.map(\.isRequired) == [true, false, false])
    }

    @Test("months that differ offer no current amount, and the firmer pace starts from the highest")
    func quickAmounts_ofUnevenMonths() {
        let plan = progress(target: 1_350, months: [
            month(1, 2027, planned: 500), month(2, 2027, planned: 500), month(3, 2027, planned: 250),
        ])
        let quick = GoalPlanSimulatorSheet.quickAmounts(for: plan)
        #expect(quick == [.init(amount: 450, isRequired: true), .init(amount: 700, isRequired: false)])
    }

    @Test("the amount every month holds keeps its cents, and the one required rounds up")
    func quickAmounts_keepTheCents() throws {
        let held = try #require(Decimal(string: "333.34"))
        let plan = progress(target: 1_000, months: (1...3).map { month($0, 2027, planned: held) })
        let quick = GoalPlanSimulatorSheet.quickAmounts(for: plan)
        #expect(quick.map(\.amount) == [held, 334, 500])
        #expect(quick.map(\.isRequired) == [false, true, false])

        let applied = try SavingsPlanCalculator.simulate(
            timeline: plan.months, targetAmount: 1_000, globalMonthlyAmount: 334, initialAmount: 0
        )
        #expect(applied.isTargetMet == true)
    }

    @Test("the slider reaches every shortcut")
    func sliderMax_coversTheShortcuts() {
        // 3'000 left on two months: 1'500, then 2'100, over twice the server's 1'000.
        let plan = progress(
            initial: 2_500, confirmed: 3_000, required: 1_000,
            months: [
                month(12, 2026, planned: 500, confirmed: 500), month(1, 2027, planned: 500),
                month(2, 2027, planned: 500),
            ]
        )
        let goal = SavingsGoal(
            id: "voyage", userId: "user", name: "Voyage", targetAmount: 6_000, targetDate: "2027-02-28",
            status: .active, createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
        )
        let viewModel = GoalPlanSimulatorViewModel(
            goal: goal, progress: plan, currency: .chf, payDay: nil, service: MockSavingsGoalService()
        )
        #expect(GoalPlanSimulatorSheet.quickAmounts(for: plan).map(\.amount) == [500, 1_500, 2_100])
        viewModel.setGlobalAmount(2_100)
        #expect(viewModel.sliderValue == 2_100)
    }

    @Test("a month already pointed no longer lowers what the others must hold")
    func quickAmounts_skipThePointedMonth() throws {
        // 3'000 there, December pointed: six months left, so 500 and not 3'000 / 7 = 428.58.
        let plan = progress(
            initial: 2_500, confirmed: 3_000, required: Decimal(3_000) / 7,
            months: [month(12, 2026, planned: 500, confirmed: 500)] + months(from: 1, planned: 500)
        )
        let quick = GoalPlanSimulatorSheet.quickAmounts(for: plan)
        #expect(quick == [.init(amount: 500, isRequired: true), .init(amount: 700, isRequired: false)])

        let applied = try SavingsPlanCalculator.simulate(
            timeline: plan.months, targetAmount: 6_000, globalMonthlyAmount: 500, initialAmount: 2_500
        )
        #expect(applied.isTargetMet == true)
    }

    @Test("what an open month already holds lowers what the others must hold")
    func quickAmounts_countWhatAnOpenMonthHolds() {
        // 1'000 pointed in December for a target of 1'200: 100 in each other month, not 400.
        let plan = progress(target: 1_200, months: [
            month(12, 2026, planned: 200, confirmed: 1_000, isLineOpen: true),
            month(1, 2027, planned: 200), month(2, 2027, planned: 200),
        ])
        #expect(GoalPlanSimulatorSheet.quickAmounts(for: plan) == [
            .init(amount: 100, isRequired: true), .init(amount: 200, isRequired: false),
            .init(amount: 300, isRequired: false),
        ])
    }

    @Test("without a target the shortcuts keep the plan's own pace, without a month to change none shows")
    func quickAmounts_withoutTargetOrOpenMonth() {
        let open = progress(target: nil, targetDate: nil, months: months(from: 1, planned: 300))
        #expect(GoalPlanSimulatorSheet.quickAmounts(for: open) == [
            .init(amount: 300, isRequired: false), .init(amount: 450, isRequired: false),
        ])
        let closed = progress(months: [month(12, 2026, planned: 500, confirmed: 500)])
        #expect(GoalPlanSimulatorSheet.quickAmounts(for: closed).isEmpty)
    }

    // MARK: - Missing forecasts

    @Test("the recovery's total starts from the money already there")
    func recoveryTotal_includesTheInitialAmount() throws {
        // 4'000 with 1'000 to start: 3'000 / 7 = 428.58 a month, 3'000.06 added.
        let plan = progress(
            target: 4_000, initial: 1_000, confirmed: 1_000, required: Decimal(3_000) / 7,
            months: [month(12, 2026)] + months(from: 1, planned: 0)
        )
        let changes = SavingsGoalDetailView.recoveryChanges(plan)
        let monthly = try #require(Decimal(string: "428.58"))
        let total = try #require(Decimal(string: "4000.06"))
        #expect(changes.count == 7)
        #expect(changes.first?.simulatedAmount == monthly)
        #expect(changes.last?.simulatedCumulative == total)
    }

    @Test("a month without a budget is not one the recovery writes")
    func recovery_leavesMonthsWithoutBudget() {
        let plan = progress(required: 400, months: [month(12, 2026), month(1, 2027, hasBudget: false)])
        #expect(SavingsGoalDetailView.recoveryChanges(plan).map(\.month.month) == [12])
    }

    @Test("a month whose planned withdrawal was taken is not repaired, and the others still are")
    func recovery_leavesTheMonthOfATakenWithdrawal() {
        let plan = progress(required: 400, months: [month(12, 2026, withdrawn: 50), month(1, 2027)])
        #expect(SavingsGoalDetailView.recoveryChanges(plan).map(\.month.month) == [1])
        #expect(plan.months.filter(\.isRepairable).map(\.month) == [1])
    }

    @Test("a month whose withdrawal is still planned keeps it: the recap's total counts it")
    func recovery_leavesTheMonthOfAPlannedWithdrawal() {
        // 5'000 to start, 250 in December, January and March, 500 taken in February.
        let plan = progress(initial: 5_000, required: 250, months: [
            month(12, 2026), month(1, 2027), month(2, 2027, withdrawalPlanned: 500), month(3, 2027),
        ])
        let changes = SavingsGoalDetailView.recoveryChanges(plan)
        #expect(changes.map(\.month.month) == [12, 1, 3])
        #expect(changes.last?.simulatedCumulative == 5_250)
    }

    @Test("the repair is offered for the current month alone, though no month ahead is left to plan")
    func recovery_ofTheLastMonth() {
        // Created in October, due in December, nothing planned.
        let plan = progress(required: 300, months: [
            month(10, 2026, isLocked: true), month(11, 2026, isLocked: true), month(12, 2026, state: .current),
        ])
        let presentation = GoalMonthByMonthPresentation(months: plan.months, initialAmount: 0, currency: .chf)

        #expect(presentation.planTitle == nil)
        #expect(SavingsGoalDetailView.repairTitle(plan, status: .active) == "Planifier décembre")
        #expect(SavingsGoalDetailView.repairTitle(plan, status: .paused) == nil)
    }

    @Test("« échéance » stays on the deadline's month when a withdrawal is planned after it")
    func deadlineMonth_isTheLastOneThatCounts() {
        let plan = progress(months: [month(6, 2027, planned: 500), month(7, 2027, isEligible: false)])
        #expect(plan.deadlineMonthId == plan.months.first?.id)
    }

    @Test("a goal without a deadline has no such month")
    func deadlineMonth_needsADate() {
        #expect(progress(targetDate: nil, months: [month(6, 2027, planned: 500)]).deadlineMonthId == nil)
    }

    // MARK: - « Si tu reprends »

    @Test("resuming takes the server's pace and the budget month being lived")
    func resumePace() throws {
        // The goal starts in March 2027: 6'000 over ten months, not over the thirteen from today.
        let paused = progress(targetDate: "2027-12-31", required: 600)
        let now = try #require(Calendar.current.date(from: DateComponents(year: 2026, month: 12, day: 28)))

        let resume = try #require(GoalResumePace(progress: paused, payDayOfMonth: 25, now: now))
        #expect(resume.monthly == 600)
        #expect(resume.start == BudgetPeriod(month: 1, year: 2027))
        #expect(resume.deadline == BudgetPeriod(month: 12, year: 2027))
        #expect(GoalResumePace(progress: paused, payDayOfMonth: nil, now: now)?.start.month == 12)
        #expect(GoalResumePace(progress: progress(required: 0), payDayOfMonth: nil, now: now) == nil)
    }

    // MARK: - Pace sentence and rounding

    @Test("a whole plan drops its sentence only when the legend already reads a pace")
    func paceSentence_staysWithoutADeadline() {
        let past = SavingsGoalPlanMonth(
            month: 11, year: 2026, state: .past, isLocked: true, plannedAmount: 300, confirmedAmount: 300,
            plannedCumulative: 300, confirmedCumulative: 300, lines: []
        )
        let hero = { (targetDate: String?, required: Decimal?) in
            GoalHeroPresentation(
                progress: self.progress(
                    target: 12_000, targetDate: targetDate, confirmed: 1_500, confirmedPace: 300,
                    required: required, months: [past]
                ),
                status: .active, currency: .chf
            )
        }
        let open = hero(nil, nil)
        #expect(open.sentence != nil)
        #expect(SavingsGoalDetailView.paceSentence(open, isPlanWhole: true) == open.sentence)

        let dated = hero("2027-06-30", 500)
        #expect(SavingsGoalDetailView.paceSentence(dated, isPlanWhole: true) == nil)
        #expect(SavingsGoalDetailView.paceSentence(dated, isPlanWhole: false) == dated.sentence)
    }

    @Test("rounding up to the cent ignores the server's floating-point noise", arguments: [
        ("100.10000000000001", "100.1"), ("428.571428571", "428.58"), ("100.101", "100.11"), ("400", "400"),
    ])
    func roundedUpToCent(raw: String, expected: String) throws {
        let amount = try #require(Decimal(string: raw))
        #expect(amount.roundedUpToCent == Decimal(string: expected))
    }

    @Test("the sample goal ends eight months later: this month is the first of its nine")
    func introSampleDeadline() throws {
        let now = try #require(Calendar.current.date(from: DateComponents(year: 2026, month: 11, day: 10)))
        let july = try #require(Calendar.current.date(from: DateComponents(year: 2027, month: 7, day: 10)))
        #expect(IntroExampleGoalCard.deadline(from: now) == Formatters.shortMonthYear.string(from: july))
    }
}
