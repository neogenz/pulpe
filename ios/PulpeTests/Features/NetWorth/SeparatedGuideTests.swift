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

    private typealias Sent = [(event: AnalyticsEvent, properties: [String: Any])]

    private func emissions(source: SeparatedGuideSource, outcomes: [SeparatedGuideOutcome]) -> Sent {
        var sent: Sent = []
        var session = SeparatedGuideSession(source: source) { sent.append(($0, $1)) }
        session.open()
        for outcome in outcomes { _ = session.finish(outcome) }
        return sent
    }

    @Test func completedEndsTheOpeningOnce() {
        // « Compris », then the view disappears and reports a skip
        let sent = emissions(source: .auto, outcomes: [.completed, .skipped])
        #expect(sent.map(\.event) == [.separatedAccountGuideViewed, .separatedAccountGuideCompleted])
        #expect(sent.allSatisfy { $0.properties as? [String: String] == ["source": "auto"] })
    }

    @Test func skippedEndsTheOpeningOnce() {
        let sent = emissions(source: .help, outcomes: [.skipped, .skipped])
        #expect(sent.map(\.event) == [.separatedAccountGuideViewed, .separatedAccountGuideSkipped])
        #expect(sent.allSatisfy { $0.properties as? [String: String] == ["source": "help"] })
    }

    @Test func disappearanceAloneIsASkip() {
        let sent = emissions(source: .auto, outcomes: [.skipped])
        #expect(sent.map(\.event) == [.separatedAccountGuideViewed, .separatedAccountGuideSkipped])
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

    // MARK: Reduce Motion

    @Test func sceneDurationCoversTheLastBeat() {
        #expect(SeparatedGuideTimeline.sceneDuration(step: 2) == StepGuideNavigation.sceneDuration(lastBeat: 5))
        #expect(SeparatedGuideTimeline.sceneDuration(step: 1) == StepGuideNavigation.sceneDuration(lastBeat: 6))
    }

    @Test func timelineIsSettledAtOnceUnderReduceMotion() {
        #expect(SeparatedGuideTimeline(isPlaying: false, reduceMotion: true).isSettled)
        #expect(!SeparatedGuideTimeline(isPlaying: false, reduceMotion: false).isSettled)
        #expect(SeparatedGuideTimeline(isPlaying: true, reduceMotion: false).isSettled)
    }
}
