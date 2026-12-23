@testable import Pulpe
import Testing

@Suite("Suggestion view model")
@MainActor
struct SuggestionViewModelTests {
    @Test
    func startsEmpty_withSendDisabled() {
        let viewModel = makeViewModel(recorder: SuggestionRecorder())

        #expect(viewModel.category == nil)
        #expect(viewModel.message.isEmpty)
        #expect(!viewModel.canSend)
    }

    @Test
    func canSend_followsTheTrimmedMessage() {
        let viewModel = makeViewModel(recorder: SuggestionRecorder())

        viewModel.updateMessage("   ")
        #expect(!viewModel.canSend)
        viewModel.updateMessage("a")
        #expect(viewModel.canSend)
    }

    @Test
    func message_isCappedAtTwoThousandCodePoints() {
        let viewModel = makeViewModel(recorder: SuggestionRecorder())

        viewModel.updateMessage(String(repeating: "😀", count: 2_001))

        #expect(viewModel.message.unicodeScalars.count == 2_000)
    }

    @Test
    func categoryToggle_selectsSwitchesThenDeselects() {
        let viewModel = makeViewModel(recorder: SuggestionRecorder())

        viewModel.toggle(.idea)
        #expect(viewModel.category == .idea)
        viewModel.toggle(.problem)
        #expect(viewModel.category == .problem)
        viewModel.toggle(.problem)
        #expect(viewModel.category == nil)
    }

    @Test
    func send_postsTrimmedMessageWithPlatformAndScreen_andTracksCategoryOnly() async throws {
        let recorder = SuggestionRecorder()
        let viewModel = makeViewModel(recorder: recorder)
        viewModel.toggle(.question)
        viewModel.updateMessage("  Comment exporter ?  ")

        #expect(await viewModel.send())

        #expect(recorder.submissions == [
            SuggestionSubmission(
                category: .question,
                message: "Comment exporter ?",
                platform: "ios",
                appVersion: "1.4.3",
                screen: "account"
            ),
        ])
        #expect(recorder.events == [TrackedEvent(event: .suggestionSent, properties: ["category": "question"])])
    }

    @Test
    func send_whileAlreadySending_submitsOnce() async {
        let recorder = SuggestionRecorder()
        let viewModel = makeViewModel(recorder: recorder)
        viewModel.updateMessage("Bravo")
        viewModel.dependencies.submit = { submission in
            try await recorder.submit(submission)
            // Second tap while the first send is still running.
            guard await recorder.submissions.count == 1 else { return }
            #expect(!(await viewModel.send()))
        }

        #expect(await viewModel.send())

        #expect(recorder.submissions.count == 1)
    }

    @Test
    func send_withoutCategory_tracksNoProperty() async {
        let recorder = SuggestionRecorder()
        let viewModel = makeViewModel(recorder: recorder)
        viewModel.updateMessage("Bravo")

        #expect(await viewModel.send())

        #expect(recorder.events == [TrackedEvent(event: .suggestionSent, properties: [:])])
        #expect(recorder.submissions.first?.category == nil)
    }

    @Test
    func failedSend_keepsTextAndCategory_andShowsFailureText() async {
        let recorder = SuggestionRecorder(failure: SuggestionTestError.unavailable)
        let viewModel = makeViewModel(recorder: recorder)
        viewModel.toggle(.problem)
        viewModel.updateMessage("Ça plante")

        #expect(!(await viewModel.send()))

        #expect(viewModel.errorMessage == "Ton message n'est pas parti. Réessaie.")
        #expect(viewModel.message == "Ça plante")
        #expect(viewModel.category == .problem)
        #expect(recorder.events.isEmpty)
    }

    @Test
    func dailyLimitSend_showsLimitText_andKeepsTextAndCategory() async {
        let recorder = SuggestionRecorder(failure: APIError.suggestionDailyLimit)
        let viewModel = makeViewModel(recorder: recorder)
        viewModel.toggle(.idea)
        viewModel.updateMessage("Une idée")

        #expect(!(await viewModel.send()))

        #expect(viewModel.errorMessage == "Tu as déjà envoyé 5 messages aujourd'hui. Réessaie demain.")
        #expect(viewModel.message == "Une idée")
        #expect(viewModel.category == .idea)
    }

    @Test
    func throttledSend_asksToWait_withoutClaimingFiveMessages() async {
        let recorder = SuggestionRecorder(failure: APIError.rateLimited)
        let viewModel = makeViewModel(recorder: recorder)
        viewModel.updateMessage("Une idée")

        #expect(!(await viewModel.send()))

        #expect(viewModel.errorMessage == "Trop de tentatives — patiente un moment")
    }

    @Test
    func frenchTexts_matchTheTicket() {
        #expect(SuggestionCategory.allCases.map(\.title) == ["Une idée", "Un problème", "Une question"])
    }

    private func makeViewModel(recorder: SuggestionRecorder) -> SuggestionViewModel {
        SuggestionViewModel(
            dependencies: SuggestionDependencies(
                submit: { try await recorder.submit($0) },
                track: { event, properties in recorder.track(event, properties) }
            ),
            appVersion: "1.4.3"
        )
    }
}

private struct TrackedEvent: Equatable {
    let event: AnalyticsEvent
    let properties: [String: String]
}

@MainActor
private final class SuggestionRecorder {
    private(set) var submissions: [SuggestionSubmission] = []
    private(set) var events: [TrackedEvent] = []
    private let failure: (any Error)?

    init(failure: (any Error)? = nil) {
        self.failure = failure
    }

    func submit(_ submission: SuggestionSubmission) throws {
        if let failure { throw failure }
        submissions.append(submission)
    }

    func track(_ event: AnalyticsEvent, _ properties: [String: String]) {
        events.append(TrackedEvent(event: event, properties: properties))
    }
}

private enum SuggestionTestError: Error {
    case unavailable
}
