@testable import Pulpe
import Testing

struct StepGuideTests {
    @Test func buttonsWalkTheStepsAndStopAtTheEnds() {
        #expect(StepGuideNavigation.next(from: 0, count: 3) == 1)
        #expect(StepGuideNavigation.next(from: 2, count: 3) == nil)
        #expect(StepGuideNavigation.previous(from: 2) == 1)
        #expect(StepGuideNavigation.previous(from: 0) == nil)
    }

    @Test func backShowsFromStepTwo() {
        #expect(!StepGuideNavigation.showsBack(step: 0))
        #expect(StepGuideNavigation.showsBack(step: 1))
        #expect(StepGuideNavigation.showsBack(step: 2))
    }

    @Test func leftSwipeGoesNextRightSwipeGoesBack() {
        #expect(StepGuideNavigation.swipeTarget(from: 1, count: 3, translation: -100) == 2)
        #expect(StepGuideNavigation.swipeTarget(from: 1, count: 3, translation: 100) == 0)
    }

    @Test func nothingOnARightSwipeAtStepOne() {
        #expect(StepGuideNavigation.swipeTarget(from: 0, count: 3, translation: 100) == nil)
    }

    @Test func nothingOnALeftSwipeAtTheLastStep() {
        #expect(StepGuideNavigation.swipeTarget(from: 2, count: 3, translation: -100) == nil)
    }

    @Test func aShortPullIsNotASwipe() {
        #expect(StepGuideNavigation.swipeTarget(from: 1, count: 3, translation: -20) == nil)
        #expect(StepGuideNavigation.swipeTarget(from: 1, count: 3, translation: 20) == nil)
    }

    @Test func replayWaitsForTheSceneAndNeverShowsUnderReduceMotion() {
        #expect(StepGuideNavigation.showsReplay(sceneHasFinished: true, reduceMotion: false))
        #expect(!StepGuideNavigation.showsReplay(sceneHasFinished: false, reduceMotion: false))
        #expect(!StepGuideNavigation.showsReplay(sceneHasFinished: true, reduceMotion: true))
    }

    @Test func sceneDurationGrowsWithItsLastBeat() {
        #expect(StepGuideNavigation.sceneDuration(lastBeat: 7) > StepGuideNavigation.sceneDuration(lastBeat: 2))
    }

    @Test func shortSceneReplaysBeforeALongOne() {
        let guide = [ReconcileGuideTimeline.sceneDuration(step: 0), ReconcileGuideTimeline.sceneDuration(step: 1)]
        #expect(guide[0] < guide[1])
        #expect(IntroTimeline.sceneDuration(step: 0) < IntroTimeline.sceneDuration(step: 2))
        #expect(SeparatedGuideTimeline.sceneDuration(step: 0) < SeparatedGuideTimeline.sceneDuration(step: 1))
    }

    /// The parent marks the guide seen on the one end of an opening: every exit must produce it, first.
    @MainActor
    @Test("every exit ends the opening once", arguments: [
        // The final button, then the view disappears.
        [ReconcileGuideOutcome.completed, .skipped],
        // « Passer » or the close button, then the view disappears.
        [.skipped, .skipped],
        // A swipe down: only the disappearance reports.
        [.skipped],
    ])
    func everyExitEndsTheOpeningOnce(exits: [ReconcileGuideOutcome]) {
        let opening = stepGuideEmissions(source: .auto, outcomes: exits)
        #expect(opening.counted.first == true)
        #expect(!opening.counted.dropFirst().contains(true))
        #expect(opening.sent.map(\.event) == [ReconcileGuideOutcome.viewedEvent, exits[0].event])
    }

    @Test func scenesAreSettledFromTheFirstFrameUnderReduceMotion() {
        #expect(ReconcileGuideTimeline(isPlaying: false, reduceMotion: true).isSettled)
        #expect(!ReconcileGuideTimeline(isPlaying: false, reduceMotion: false).isSettled)
        #expect(ReconcileGuideTimeline(isPlaying: true, reduceMotion: false).isSettled)
    }
}
