import Foundation
@testable import Pulpe
import Testing

/// The V2 goal hero card is one conditional line after another. Asserting the branch,
/// resolved against the same catalog lookup, keeps these tests about which line shows.
@MainActor
struct GoalHeroPresentationTests {
    private let currency = SupportedCurrency.chf

    private func makeMonth(
        month: Int,
        state: SavingsPlanMonthState,
        isLocked: Bool,
        planned: Decimal = 300,
        projectedCumulative: Decimal? = nil
    ) -> SavingsGoalPlanMonth {
        SavingsGoalPlanMonth(
            month: month,
            year: 2099,
            state: state,
            isLocked: isLocked,
            plannedAmount: planned,
            confirmedAmount: 0,
            plannedCumulative: planned,
            confirmedCumulative: 0,
            projectedCumulative: projectedCumulative,
            lines: []
        )
    }

    private func makeProgress(
        targetAmount: Decimal? = 3_000,
        targetDate: String? = "2099-12-14",
        startDate: String? = "2099-01-05",
        plannedProjection: Decimal = 3_600,
        projected: Decimal? = 3_600,
        confirmed: Decimal = 2_100,
        initialAmount: Decimal = 0,
        achievementPercent: Int? = 70,
        required: Decimal? = 320,
        paceStatus: SavingsGoalPaceStatus? = .onTrack,
        linkedLineCount: Int = 1,
        isOverdue: Bool = false,
        suggestCompletion: Bool? = false,
        months: [SavingsGoalPlanMonth]? = nil
    ) -> SavingsGoalProgress {
        SavingsGoalProgress(
            goalId: "g1",
            status: .active,
            startDate: startDate,
            targetAmount: targetAmount,
            targetDate: targetDate,
            plannedCumulative: 2_400,
            plannedProjection: plannedProjection,
            confirmed: confirmed,
            initialAmount: initialAmount,
            achievementPercent: achievementPercent,
            monthsElapsed: 6,
            monthsRemaining: 6,
            isOverdue: isOverdue,
            pace: 300,
            confirmedPace: 300,
            required: required,
            projected: projected,
            paceStatus: paceStatus,
            suggestCompletion: suggestCompletion,
            linkedLineCount: linkedLineCount,
            originalTargetAmount: nil,
            originalCurrency: nil,
            targetCurrency: nil,
            exchangeRate: nil,
            months: months ?? [
                makeMonth(month: 5, state: .past, isLocked: true),
                makeMonth(month: 6, state: .current, isLocked: false),
            ]
        )
    }

    @Test func ordinaryActiveGoalShowsTheSentence() {
        let hero = GoalHeroPresentation(progress: makeProgress(), status: .active, currency: currency)
        #expect(hero.sentence?.contains("320") == true)
        #expect(hero.caption == AppLocale.string("Épargné sur \(Decimal(3_000).asAmount(for: currency))"))
        #expect(hero.dateLine?.identifier == "savingsGoalDeadlineRange")
    }

    @Test func barSaysWhatIsLeftThenWhatIsMissingOnceLate() {
        let ordinary = GoalHeroPresentation(progress: makeProgress(), status: .active, currency: currency)
        #expect(ordinary.bar?.trailing == AppLocale.string("il reste \(Decimal(900).asAmount(for: currency))"))

        let late = GoalHeroPresentation(progress: makeProgress(isOverdue: true), status: .active, currency: currency)
        #expect(late.bar?.trailing == AppLocale.string("il manque \(Decimal(900).asAmount(for: currency))"))
        #expect(late.sentence == nil)
    }

    @Test func reachedGoalSaysCibleAtteinte() {
        let hero = GoalHeroPresentation(
            progress: makeProgress(confirmed: 3_000, achievementPercent: 100, suggestCompletion: true),
            status: .active,
            currency: currency
        )
        #expect(hero.bar?.trailing == AppLocale.string("cible atteinte"))
        #expect(hero.sentence == nil)
    }

    @Test func pausedGoalMutesTheBarAndDropsTheSentence() {
        let hero = GoalHeroPresentation(progress: makeProgress(), status: .paused, currency: currency)
        #expect(hero.bar?.isMuted == true)
        #expect(hero.sentence == nil)
    }

    @Test func initialAmountJoinsTheCaption() {
        let hero = GoalHeroPresentation(progress: makeProgress(initialAmount: 400), status: .active, currency: currency)
        let target = Decimal(3_000).asAmount(for: currency)
        let initial = Decimal(400).asAmount(for: currency)
        #expect(hero.caption == AppLocale.string("Épargné sur \(target) · dont \(initial) de départ"))
    }

    @Test func goalInProgressCarriesItsNoteAndPaceWhileASettledOneDoesNot() {
        let ordinary = GoalHeroPresentation(progress: makeProgress(), status: .active, currency: currency)
        // `monthsRemaining` 6 counts the month being lived: five are left after it.
        #expect(ordinary.note == AppLocale.string("encore \(5) mois"))
        #expect(!ordinary.isSettled)
        let pace = Decimal(320).asAmount(for: currency)
        let left = Decimal(900).asAmount(for: currency)
        #expect(ordinary.paceLegend == AppLocale.attributed("**\(pace)** par mois · Reste **\(left)**"))

        let paused = GoalHeroPresentation(progress: makeProgress(), status: .paused, currency: currency)
        #expect(paused.isSettled && paused.note == nil && paused.paceLegend == nil)
    }

    @Test("the note counts every month left when the plan has not started")
    func note_countsTheMonthsStillToPay() {
        let note = { (isEligible: Bool) in
            let current = SavingsGoalPlanMonth(
                month: 12, year: 2098, state: .current, isLocked: false, isContributionEligible: isEligible,
                plannedAmount: 0, confirmedAmount: 0, plannedCumulative: 0, confirmedCumulative: 0, lines: []
            )
            return GoalHeroPresentation(
                progress: self.makeProgress(months: [current]), status: .active, currency: self.currency
            ).note
        }
        #expect(note(true) == AppLocale.string("encore \(5) mois"))
        #expect(note(false) == AppLocale.string("encore \(6) mois"))
    }

    @Test func noTargetMeansNoBar() {
        let hero = GoalHeroPresentation(progress: makeProgress(targetAmount: nil), status: .active, currency: currency)
        #expect(hero.bar == nil)
    }

    @Test("Pausing says nothing while the sheet that tells it is up; the other changes keep their toast")
    @MainActor
    func statusMessageStaysOffTheStopSheet() {
        #expect(SavingsGoalDetailView.statusMessage(.paused, opensStopSheet: true) == nil)
        #expect(SavingsGoalDetailView.statusMessage(.paused, opensStopSheet: false) == "Objectif mis en pause")
        #expect(SavingsGoalDetailView.statusMessage(.active, opensStopSheet: false) == "Objectif ré-ouvert")
    }

    @Test("« Retraits » shows on a reached goal only")
    @MainActor
    func withdrawalsShowOnAReachedGoal() {
        #expect(SavingsGoalDetailView.showsWithdrawals(makeProgress(), status: .completed))
        #expect(SavingsGoalDetailView.showsWithdrawals(makeProgress(suggestCompletion: true), status: .active))
        #expect(!SavingsGoalDetailView.showsWithdrawals(makeProgress(), status: .active))
        #expect(!SavingsGoalDetailView.showsWithdrawals(makeProgress(suggestCompletion: true), status: .paused))
    }

    @Test func dateLineSaysTheOnlyDateTheGoalHas() {
        func line(start: String?, end: String?) -> GoalHeroPresentation.DateLine? {
            GoalHeroPresentation(
                progress: makeProgress(targetDate: end, startDate: start), status: .active, currency: currency
            ).dateLine
        }
        #expect(line(start: nil, end: "2099-12-14")?.text == "Échéance décembre 2099")
        #expect(line(start: "2099-01-05", end: nil)?.text == "Depuis janvier 2099")
        #expect(line(start: nil, end: nil) == nil)
    }

    @Test func pointingDateReadsWithAndWithoutFractionalSeconds() {
        let plain = GoalHeroPresentation.parseTimestamp("2026-08-24T10:00:00Z")
        #expect(plain != nil)
        #expect(GoalHeroPresentation.parseTimestamp("2026-08-24T10:00:00.000Z") == plain)
        #expect(GoalHeroPresentation.parseTimestamp("hier") == nil)
    }

    @Test func sentenceNamesTheYearOfAMonthOutsideThisOne() throws {
        func sentence(readIn year: Int) throws -> String {
            let now = try #require(Calendar.current.date(from: DateComponents(year: year, month: 7, day: 1)))
            let progress = makeProgress(targetDate: "2028-06-15", startDate: "2026-08-05")
            return try #require(
                GoalHeroPresentation(progress: progress, status: .active, currency: currency, now: now).sentence
            )
        }
        let started = try sentence(readIn: 2026)
        #expect(started.contains("pour finir en juin 2028."))
        #expect(started.contains("Depuis août, tu mets"))
        let ending = try sentence(readIn: 2028)
        #expect(ending.contains("pour finir en juin."))
        #expect(ending.contains("Depuis août 2026, tu mets"))
    }
}
