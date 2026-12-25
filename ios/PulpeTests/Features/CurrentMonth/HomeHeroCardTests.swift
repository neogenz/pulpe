import Charts
import Foundation
@testable import Pulpe
import Testing

/// What the home hero *says* about a month. The period arithmetic it says it about lives
/// in `BalanceTrajectoryTests`.
struct HomeHeroCardTests {
    @Test func estimateComparison_keepsSignedMeaning() {
        let state = HeroVerdictPresentation(
            plannedBalance: 450,
            estimatedBalance: 800
        )

        #expect(state.estimatedBalance == 800)
        #expect(state.variance == 350)
        #expect(state.verdict == .gain)

        let onPlan = HeroVerdictPresentation(
            plannedBalance: 450,
            estimatedBalance: 450
        )
        #expect(onPlan.variance == 0)
        #expect(onPlan.verdict == .onPlan)
    }

    @Test func estimateComparison_usesCentPrecision() {
        let dust = HeroVerdictPresentation(plannedBalance: 58.50, estimatedBalance: 58.504)
        #expect(dust.estimatedBalance == 58.50)
        #expect(dust.variance == 0)
        #expect(dust.verdict == .onPlan)

        let cent = HeroVerdictPresentation(plannedBalance: 58.50, estimatedBalance: 58.49)
        #expect(cent.variance == -0.01)
        #expect(cent.verdict == .overrun)
    }

    @Test func verdictSentence_datesTheDayTheMonthLeftItsPlan() throws {
        // The plot draws the gap and the metric beside it prints the figure. The one thing
        // neither can say is *when* it opened, so that is all the sentence is for.
        let below = HeroVerdictPresentation(
            plannedBalance: 2_500,
            estimatedBalance: 1_800,
            driftDate: try date(year: 2026, month: 7, day: 6)
        )
        #expect(below.verdictText == "Depuis le 6 juillet, il te reste moins que prévu.")

        let above = HeroVerdictPresentation(
            plannedBalance: 2_500,
            estimatedBalance: 2_900,
            driftDate: try date(year: 2026, month: 7, day: 6)
        )
        #expect(above.verdictText == "Depuis le 6 juillet, il te reste plus que prévu.")

        // "le 1 août" reads as a typo in a sentence; French declines this one day.
        let firstOfMonth = HeroVerdictPresentation(
            plannedBalance: 2_500,
            estimatedBalance: 1_800,
            driftDate: try date(year: 2026, month: 8, day: 1)
        )
        #expect(firstOfMonth.verdictText == "Depuis le 1er août, il te reste moins que prévu.")

        // Where a new account lands right after onboarding: lines exist, nothing spent, so
        // the forecast still sits on the plan it opened on. That is a fact about the month,
        // not a compliment paid for a comparison nobody has made.
        let fresh = HeroVerdictPresentation(plannedBalance: 2_500, estimatedBalance: 2_500)
        #expect(fresh.verdict == .onPlan)
        #expect(fresh.verdictText == "Tu es pile sur ton plan.")

        // No plot to date the departure from: the sentence drops the clause, not the verdict.
        let undated = HeroVerdictPresentation(plannedBalance: 2_500, estimatedBalance: 1_800)
        #expect(undated.verdictText == "Il te reste moins que prévu.")
    }

    @Test func deficitAcrossZero_isOverrunAndDeficit() {
        let state = HeroVerdictPresentation(
            plannedBalance: 450,
            estimatedBalance: -3000
        )

        #expect(state.estimatedBalance == -3000)
        #expect(state.variance == -3450)
        #expect(state.verdict == .overrun)
    }

    @MainActor
    @Test func chartDomain_runsFromZeroToTheOpeningSoTheAreaIsWhatIsLeft() {
        // V2 `Main`: zero sits on the bottom edge and pay day's amount near the top, under a
        // tenth of sky, so the filled area under the stroke reads as what the month has left.
        let month = trajectory(landing: [2_500, 2_400, 2_299], plannedOutflows: 9_000)
        let domain = HomeHeroCard.chartYDomain(for: month)
        #expect(domain.lowerBound == 0)
        #expect(domain.upperBound == 11_500 + 11_500 * DesignTokens.HomeChart.topSlackRatio)

        // A month that goes below zero lowers the floor to its lowest drawn point, the dotted
        // trend included.
        let short = trajectory(landing: [100, 80, -40])
        // Its trend lands at -55.56, below the -40 the real stroke reached.
        #expect(HomeHeroCard.chartYDomain(for: short).lowerBound < -40)
    }

    /// Without its two figures the sentence only repeated the verdict above it.
    @MainActor
    @Test func rhythm_isSilentUnderThePrivacyMode() throws {
        var drifting = trajectory(landing: [2_500, 2_400, 2_299], plannedOutflows: 9_000, totalDays: 31)
        drifting.periodStart = try date(year: 2026, month: 12, day: 1)
        #expect(HomeHeroCard.rhythmSentence(for: drifting, currency: .chf, amountsHidden: false) != nil)
        #expect(HomeHeroCard.rhythmSentence(for: drifting, currency: .chf, amountsHidden: true) == nil)
    }

    @MainActor
    @Test func chartDomain_leavesOutTheTrendOnTheLastDayWhereItIsNotDrawn() {
        // Last day: the plan kept 1 000, an expense still to come takes the landing to -4 000.
        // The real stroke ends at -3 100 and nothing draws the -4 000 landing.
        let lastDay = trajectory(landing: [1_000, -4_000], plannedOutflows: 900, totalDays: 1)
        #expect(HomeHeroCard.projection(for: lastDay).isEmpty)
        #expect(!HomeHeroCard.chartYDomain(for: lastDay).contains(-4_000))
    }

    @MainActor
    @Test func plan_fallsFromTheOpeningAmountToWhatThePeriodKeeps() {
        let plan = HomeHeroCard.plan(for: trajectory(landing: [2_500, 1_800], plannedOutflows: 9_000, totalDays: 31))
        #expect(plan.map(\.day) == [0, 31])
        #expect(plan.map(\.balance) == [11_500, 2_500])
    }

    @MainActor
    @Test func chartDomain_holdsEveryReadingIncludingAMonthThatNeverMoved() {
        let drifted = trajectory(landing: [100, 80, -40])
        let driftedDomain = HomeHeroCard.chartYDomain(for: drifted)
        #expect(driftedDomain.contains(100))
        #expect(driftedDomain.contains(-40))

        // A month held exactly on plan is a single value, and still needs a frame to sit in.
        let flat = trajectory(landing: [50, 50, 50])
        let flatDomain = HomeHeroCard.chartYDomain(for: flat)
        #expect(flatDomain.lowerBound < 50)
        #expect(flatDomain.upperBound > 50)
    }

    @Test func drift_isTheDistanceFromThePlanTheLineOpenedOn() {
        let held = trajectory(landing: [1_000, 1_000, 1_000])
        #expect(held.plannedBalance == 1_000)
        #expect(held.estimatedBalance == 1_000)
        #expect(held.drift == 0)

        let slipped = trajectory(landing: [1_000, 1_000, 900])
        #expect(slipped.drift == -100)
    }

    @MainActor
    @Test func chartLabel_speaksPayDayTodayAndTheLandingAsTheBoardWritesThem() throws {
        // Day 10 of 31 from 25 October: 11 500 on pay day, 10 800 left today.
        var drifted = trajectory(
            landing: Array(repeating: Decimal(2_500), count: 10) + [1_800],
            plannedOutflows: 9_000,
            totalDays: 31
        )
        drifted.periodStart = try date(year: 2026, month: 10, day: 25)
        let spoken = HomeHeroCard.chartAccessibilityLabel(for: drifted, currency: .chf, amountsHidden: false)
        #expect(spoken.hasPrefix(
            "Ce qu’il te reste jour après jour : 11’500 à la paie du 25 octobre, 10’800 aujourd’hui, "
        ))
        #expect(spoken.hasSuffix(" estimés le 24 novembre."))

        // Pay day itself: nothing lived yet, so no « aujourd'hui »; the month still lands on
        // what the plan keeps once its 9 000 have gone out.
        var payDay = trajectory(landing: [2_500, 2_500], plannedOutflows: 9_000, totalDays: 31)
        payDay.periodStart = try date(year: 2026, month: 10, day: 25)
        #expect(
            HomeHeroCard.chartAccessibilityLabel(for: payDay, currency: .chf, amountsHidden: false)
                == "Ce qu’il te reste jour après jour : 11’500 à la paie du 25 octobre, 2’500 estimés le 24 novembre."
        )

        // Below zero is said with a minus, not dropped.
        let short = trajectory(landing: [100, -40], totalDays: 31)
        #expect(HomeHeroCard.chartAccessibilityLabel(for: short, currency: .chf, amountsHidden: false)
            .contains("\u{2212}"))

        let masked = HomeHeroCard.chartAccessibilityLabel(for: drifted, currency: .chf, amountsHidden: true)
        let leaksADigit = masked.contains(where: \.isNumber)
        #expect(!leaksADigit)
    }

    @MainActor
    @Test func todayNote_goesWhereTheStrokesLeaveItRoom() {
        func note(day: Int, balance: Decimal) -> HomeHeroCard.TodayNote {
            HomeHeroCard.todayNote(
                for: .init(day: day, balance: balance), in: 0.0 ... 100.0, today: day, totalDays: 30
            )
        }
        // Mid-plot: above and to the right, as on the board.
        #expect(note(day: 10, balance: 50) == .above)
        // The second half, no room to the right: under the dot, or over a low one.
        #expect(note(day: 15, balance: 50) == .above)
        #expect(note(day: 16, balance: 60) == .belowLate)
        #expect(note(day: 16, balance: 50) == .aboveLate)
        #expect(note(day: 30, balance: 0) == .aboveLate)
        // Near the top mid-month: under the dot, left of the dotted stroke that leaves rightwards.
        #expect(note(day: 10, balance: 95) == .belowLeft)
        #expect(note(day: 27, balance: 95) == .belowLate)
        // Day 1, the dot on the plot's leading edge: under it and to its right.
        #expect(note(day: 1, balance: 95) == .belowRight)
    }

    /// Lower, the late note met the lifted end date; shifted by an offset instead of an inset, the
    /// first days' note left the screen by its first letter.
    @Test func todayNote_underTheDotStaysOnScreenAndOffTheEndDate() {
        #expect(HomeHeroCard.TodayNote.belowLate.offset.height < HomeHeroCard.TodayNote.belowLeft.offset.height)
        for note in [HomeHeroCard.TodayNote.belowLeft, .belowLate] {
            #expect(note.insets.leading == DesignTokens.HomeChart.dateInset)
            #expect(note.offset.width == 0)
        }
    }

    @Test func endDate_sitsWhereTheBoardsPutIt() {
        let plot = CGSize(width: 390, height: 150)
        func lift(from dot: CGPoint, landing: CGFloat) -> CGFloat {
            HomeHeroCard.endDateLift(
                size: CGSize(width: 50, height: 16), plot: plot, strokes: [dot, CGPoint(x: 390, y: landing)]
            )
        }
        // `Main`: the dotted stroke lands high enough, the date stays at the bottom.
        #expect(lift(from: CGPoint(x: 117, y: 46), landing: 121) == 0)
        // `Accueil-a-combler`: it lands on the bottom edge, the date goes just above it.
        #expect(abs(lift(from: CGPoint(x: 117, y: 76), landing: 149) - 15) < 2)
        // A month falling in its last days: the date stays at the bottom, left of the fall.
        #expect(lift(from: CGPoint(x: 365, y: 40), landing: 150) == 0)
    }

    @Test(arguments: [CGFloat(375), 402], [CGSize(width: 40, height: 16), CGSize(width: 62, height: 24)])
    func endDate_neverTouchesAStroke(width: CGFloat, date: CGSize) {
        let plot = CGSize(width: width, height: 150)
        let right = width - DesignTokens.HomeChart.dateInset
        for day in 1 ... 30 {
            for dotY in stride(from: CGFloat(10), through: 150, by: 10) {
                for landing in stride(from: CGFloat(10), through: 150, by: 10) {
                    let dot = CGPoint(x: width * CGFloat(day) / 30, y: dotY)
                    let strokes = [CGPoint(x: 0, y: 10), dot, CGPoint(x: width, y: landing)]

                    let lift = HomeHeroCard.endDateLift(size: date, plot: plot, strokes: strokes)

                    let bottom = plot.height - DesignTokens.HomeChart.dateBottomInset - lift
                    let touches = stride(from: right - date.width, through: right, by: 1).contains { x in
                        let (start, end) = x <= dot.x ? (strokes[0], dot) : (dot, strokes[2])
                        let y = start.y + (end.y - start.y) * (x - start.x) / (end.x - start.x)
                        return y > bottom - date.height && y < bottom
                    }
                    #expect(!touches, "day \(day), dot \(dotY), landing \(landing)")
                }
            }
        }
    }

    @Test func onPlanSentence_highlightsOnlyItsVerdictInEveryLanguage() {
        let fresh = HeroVerdictPresentation(plannedBalance: 2_500, estimatedBalance: 2_500)
        #expect(highlighted(in: fresh.verdictSentence) == ["pile sur ton plan"])

        let expected = ["de": "genau auf Plan", "en": "right on plan", "it": "perfettamente in linea col piano"]
        for (language, run) in expected {
            let sentence = AppLocale.attributed("Tu es **pile sur ton plan**.", locale: Locale(identifier: language))
            #expect(highlighted(in: sentence) == [run], "\(language)")
        }

        // Any other verdict has nothing to mark.
        let below = HeroVerdictPresentation(plannedBalance: 2_500, estimatedBalance: 1_800)
        #expect(highlighted(in: below.verdictSentence).isEmpty)
    }

    private func highlighted(in sentence: AttributedString) -> [String] {
        sentence.runs
            .filter { $0.inlinePresentationIntent?.contains(.stronglyEmphasized) == true }
            .map { String(sentence[$0.range].characters) }
    }

    @Test func heroCopyDropsPlanVarianceAndDailyRateKpis() throws {
        let sourceFile = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appending(path: "Pulpe/Features/CurrentMonth/Components/HomeHeroCard.swift")
        let source = try String(contentsOf: sourceFile, encoding: .utf8)

        #expect(!source.contains("\"Écart estimé\""))
        #expect(!source.contains("\"Plan\""))
        #expect(!source.contains("/jour"))
    }

    /// One reading per day, so the origin is the plan and the last point is the estimate —
    /// the shape `calculateBalanceTrajectory` always returns. `totalDays` defaults to one
    /// day past today; pass `today + 1`'s value to sit on the last day of the period.
    private func trajectory(
        landing: [Decimal],
        driftDate: Date? = nil,
        plannedOutflows: Decimal = 0,
        totalDays: Int? = nil
    ) -> BudgetFormulas.BalanceTrajectory {
        let today = max(landing.count - 1, 1)
        let points = landing.enumerated().map {
            BudgetFormulas.BalanceTrajectory.Point(day: $0.offset, balance: $0.element)
        }
        // The real stroke opens on what the period had and falls by the same drift, so a
        // fixture written in landing terms still draws a coherent burn-down.
        let opening = (landing.first ?? 0) + plannedOutflows
        return BudgetFormulas.BalanceTrajectory(
            landing: points,
            plannedAvailable: opening,
            real: points.map { .init(day: $0.day, balance: opening + $0.balance - (landing.first ?? 0)) },
            driftDate: driftDate,
            plannedOutflows: plannedOutflows,
            today: today,
            totalDays: totalDays ?? today + 1
        )
    }

    private func date(year: Int, month: Int, day: Int) throws -> Date {
        try #require(Calendar.current.date(
            from: DateComponents(year: year, month: month, day: day)
        ))
    }
}
