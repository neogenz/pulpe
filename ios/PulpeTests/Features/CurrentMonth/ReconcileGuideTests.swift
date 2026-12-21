@testable import Pulpe
import Testing

@MainActor
struct ReconcileGuideTests {
    // MARK: Gate

    /// The sheet marks the guide seen on the one `onFinish` of an opening: every exit must produce it, first.
    @Test("every exit ends the opening once, so the guide is marked seen whatever the exit", arguments: [
        // « Comparer maintenant », then the view disappears.
        [ReconcileGuideOutcome.completed, .skipped],
        // « Passer » or the close button, then the view disappears.
        [.skipped, .skipped],
        // A swipe down: only the disappearance reports.
        [.skipped],
    ])
    func everyExitEndsTheOpeningOnce(exits: [ReconcileGuideOutcome]) {
        var session = ReconcileGuideSession(source: .auto) { _, _ in }
        session.open()
        let finishes = exits.map { session.finish($0) }
        let first = finishes.first ?? nil
        let ended = finishes.compactMap { $0 }
        #expect(first == exits.first)
        #expect(ended.count == 1)
    }

    // MARK: Content

    @Test func sampleTotalGoesThousandNineHundredEightHundred() {
        #expect(ReconcileGuideSample.start == 1000)
        #expect(ReconcileGuideSample.afterEssence == 900)
        #expect(ReconcileGuideSample.afterRestaurant == 800)
    }

    @Test func threeScenesThenTheForm() {
        #expect(ReconcileGuideStep.allCases == [.same, .gap, .card])
        #expect(ReconcileGuideStep.same.next == .gap)
        #expect(ReconcileGuideStep.card.next == nil)
    }

    @Test func sampleAmountsFollowTheCurrencyLocale() {
        #expect(ReconcileGuideSample.afterEssence.asAmount(for: .chf) == "900")
        #expect(ReconcileGuideSample.afterEssence.asAmount(for: .eur) == "900")
    }

    @Test func titlesAndSentencesAreTheValidatedOnes() {
        #expect(ReconcileGuideCopy.title(.same) == "Pulpe et ta banque doivent dire pareil")
        #expect(ReconcileGuideCopy.title(.gap) == "Un écart ? Pulpe te montre d'où il vient")
        #expect(ReconcileGuideCopy.title(.card) == "Carte de crédit : le débit arrive plus tard")
        #expect(ReconcileGuideCopy.message(.gap)
            == "Souvent, c'est une dépense pas encore pointée. Tu la pointes ici, c'est réglé.")
    }

    @Test("the guide says pointer, never cocher", arguments: ReconcileGuideStep.allCases)
    func noScenePrintsCocher(step: ReconcileGuideStep) {
        let texts = [ReconcileGuideCopy.title(step), ReconcileGuideCopy.message(step)]
        #expect(texts.allSatisfy { !$0.lowercased().contains("coch") })
    }

    @Test("the comparison's link to the other rows says pointer, singular and plural")
    func othersLinkSaysPointer() {
        #expect(AppLocale.string("Voir les \(1) autres à pointer") == "Voir 1 autre à pointer")
        #expect(AppLocale.string("Voir les \(19) autres à pointer") == "Voir les 19 autres à pointer")
    }

    @Test func sceneThreeCaptionTellsTheCardStory() {
        let caption = ReconcileGuideCopy.caption(.card, currency: .chf)
        #expect(caption.contains("800") && caption.contains("900") && caption.contains("100"))
    }

        // MARK: Events

    private typealias Sent = [(event: AnalyticsEvent, source: String?)]

    /// Runs one opening, ending with `outcomes` in order (the last ones model the view's
    /// disappearance reporting after a button), and returns what was emitted.
    private func emissions(source: ReconcileGuideSource, outcomes: [ReconcileGuideOutcome]) -> Sent {
        var sent: Sent = []
        var session = ReconcileGuideSession(source: source) { event, properties in
            sent.append((event, properties["source"] as? String))
        }
        session.open()
        for outcome in outcomes { _ = session.finish(outcome) }
        return sent
    }

    @Test func firstOpeningEmitsViewedThenCompletedOnce() {
        // « Comparer maintenant », then the view disappears and reports a skip
        let sent = emissions(source: .auto, outcomes: [.completed, .skipped])
        #expect(sent.map(\.event) == [.accountReconciliationGuideViewed, .accountReconciliationGuideCompleted])
        let allAuto = sent.allSatisfy { $0.source == "auto" }
        #expect(allAuto)
    }

    @Test func replayEmitsViewedThenSkippedOnce() {
        let sent = emissions(source: .help, outcomes: [.skipped, .skipped])
        #expect(sent.map(\.event) == [.accountReconciliationGuideViewed, .accountReconciliationGuideSkipped])
        let allHelp = sent.allSatisfy { $0.source == "help" }
        #expect(allHelp)
    }

    @Test func outcomesMapToTheSharedEvents() {
        #expect(ReconcileGuideOutcome.completed.event == .accountReconciliationGuideCompleted)
        #expect(ReconcileGuideOutcome.skipped.event == .accountReconciliationGuideSkipped)
    }

    @Test func eventsCarryTheSourceAndNothingElse() {
        var properties: [[String: Any]] = []
        var session = ReconcileGuideSession(source: .help) { _, props in properties.append(props) }
        session.open()
        _ = session.finish(.skipped)
        #expect(properties.count == 2)
        let onlySource = properties.allSatisfy { $0.count == 1 && $0["source"] as? String == "help" }
        #expect(onlySource)
    }

    @Test func eachSceneReplaysAfterItsOwnLastBeat() {
        #expect(ReconcileGuideTimeline.sceneDuration(step: 0) == StepGuideNavigation.sceneDuration(lastBeat: 3))
        #expect(ReconcileGuideTimeline.sceneDuration(step: 1) == StepGuideNavigation.sceneDuration(lastBeat: 9))
        #expect(ReconcileGuideTimeline.sceneDuration(step: 2) == StepGuideNavigation.sceneDuration(lastBeat: 8))
    }

    // MARK: Reduce Motion

    @Test("the two totals agree at the end of every scene", arguments: ReconcileGuideStep.allCases)
    func totalsAgreeOnceSettled(step: ReconcileGuideStep) {
        let reduced = ReconcileGuideTimeline(isPlaying: false, reduceMotion: true)
        #expect(ReconcileGuideFigures(step: step, isSettled: reduced.isSettled).isEqual)
    }

    @Test func sceneTwoStartsOnTheGapThenPulpeDrops() {
        let before = ReconcileGuideFigures(step: .gap, isSettled: false)
        #expect((before.bank, before.pulpe) == (900, 1000))
        let after = ReconcileGuideFigures(step: .gap, isSettled: true)
        #expect((after.bank, after.pulpe) == (900, 900))
    }

    @Test func sceneThreeStartsOnTheCardGapThenBankDrops() {
        let before = ReconcileGuideFigures(step: .card, isSettled: false)
        #expect((before.bank, before.pulpe) == (900, 800))
        let after = ReconcileGuideFigures(step: .card, isSettled: true)
        #expect((after.bank, after.pulpe) == (800, 800))
    }

    @Test func settledStartsFromTheFirstFrameUnderReduceMotion() {
        #expect(ReconcileGuideTimeline(isPlaying: false, reduceMotion: true).isSettled)
        #expect(!ReconcileGuideTimeline(isPlaying: false, reduceMotion: false).isSettled)
        #expect(ReconcileGuideTimeline(isPlaying: true, reduceMotion: false).isSettled)
    }
}
