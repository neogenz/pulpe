@testable import Pulpe
import Testing

@MainActor
struct SeparatedGuideTests {
    // MARK: Sample

    @Test func sampleDerivesTheTicketFigures() {
        #expect(SeparatedGuideSample.available == 4000)
        #expect(SeparatedGuideSample.account == 3000)
        #expect(SeparatedGuideSample.rent == 2000)
        #expect(SeparatedGuideSample.share == 1000)
        #expect(SeparatedGuideSample.accountAfterRent == 1000)
        #expect(SeparatedGuideSample.availableAfterShare == 3000)
        #expect(SeparatedGuideSample.accountAfterShare == 2000)
    }

    @Test func threeScenes() {
        #expect(SeparatedGuideStep.allCases.count == 3)
        #expect(SeparatedGuideStep.separate.next == .spend)
        #expect(SeparatedGuideStep.share.next == nil)
    }

    // MARK: Events

    @Test func completedEndsTheOpeningOnce() {
        // « Compris », then the view disappears and reports a skip
        let sent = stepGuideEmissions(source: .auto, outcomes: [SeparatedGuideOutcome.completed, .skipped]).sent
        #expect(sent.map(\.event) == [.separatedAccountGuideViewed, .separatedAccountGuideCompleted])
        #expect(sent.map { $0.properties as? [String: String] } == [["source": "auto"], ["source": "auto"]])
    }

    @Test func skippedEndsTheOpeningOnce() {
        let sent = stepGuideEmissions(source: .help, outcomes: [SeparatedGuideOutcome.skipped, .skipped]).sent
        #expect(sent.map(\.event) == [.separatedAccountGuideViewed, .separatedAccountGuideSkipped])
        #expect(sent.map { $0.properties as? [String: String] } == [["source": "help"], ["source": "help"]])
    }

    // MARK: Gate

    @Test("opens by itself only on a first manual move to off", arguments: [
        (false, false, true),
        (false, true, false),
        (true, false, false),
        (true, true, false),
    ])
    func gate(hasSeen: Bool, isCounted: Bool, opens: Bool) {
        #expect(SeparatedGuideGate.opensByItself(hasSeen: hasSeen, isCounted: isCounted) == opens)
    }

    // MARK: Timeline

    @Test func sceneDurationCoversTheLastBeat() {
        #expect(SeparatedGuideTimeline.sceneDuration(step: 2) == StepGuideNavigation.sceneDuration(lastBeat: 5))
        #expect(SeparatedGuideTimeline.sceneDuration(step: 1) == StepGuideNavigation.sceneDuration(lastBeat: 6))
    }
}
