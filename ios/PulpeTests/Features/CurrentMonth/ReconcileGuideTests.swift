@testable import Pulpe
import Testing

@MainActor
struct ReconcileGuideTests {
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

    @Test func firstOpeningEmitsViewedThenCompletedOnce() {
        // « Comparer maintenant », then the view disappears and reports a skip
        let sent = stepGuideEmissions(source: .auto, outcomes: [ReconcileGuideOutcome.completed, .skipped]).sent
        #expect(sent.map(\.event) == [.accountReconciliationGuideViewed, .accountReconciliationGuideCompleted])
        #expect(sent.map { $0.properties as? [String: String] } == [["source": "auto"], ["source": "auto"]])
    }

    @Test func replayEmitsViewedThenSkippedOnce() {
        let sent = stepGuideEmissions(source: .help, outcomes: [ReconcileGuideOutcome.skipped, .skipped]).sent
        #expect(sent.map(\.event) == [.accountReconciliationGuideViewed, .accountReconciliationGuideSkipped])
        #expect(sent.map { $0.properties as? [String: String] } == [["source": "help"], ["source": "help"]])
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
}
