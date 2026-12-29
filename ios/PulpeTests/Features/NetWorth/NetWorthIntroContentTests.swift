@testable import Pulpe
import Testing

struct NetWorthIntroContentTests {
    @Test func sampleTotalsTellOneStory() {
        #expect(NetWorthIntroSample.assets.map(\.value) == [4000, 1000, 5000])
        #expect(NetWorthIntroSample.gross == 10000)
        #expect(NetWorthIntroSample.debt == 3000)
        #expect(NetWorthIntroSample.net == 7000)
    }

    @Test func pointedSavingsMoveTheMoneyBetweenTheTwoAccounts() {
        #expect(NetWorthIntroSample.savingsLine == 1000)
        #expect(NetWorthIntroSample.checkingAfter == 3000)
        #expect(NetWorthIntroSample.savingsAfter == 2000)
        // The money only moves: the total does not change
        #expect(NetWorthIntroSample.checkingAfter + NetWorthIntroSample.savingsAfter
            == NetWorthIntroSample.checking + NetWorthIntroSample.savings)
    }

    @Test func savingsStepNamesTheAmountWithItsCurrency() {
        #expect(NetWorthIntroSheet.message(.update, currency: .chf).contains("1\u{2019}000\u{00A0}CHF"))
    }

    @Test(arguments: zip(
        [
            (step: NetWorthIntroStep.overview, isEmpty: false),
            (step: .netWorth, isEmpty: true),
            (step: .update, isEmpty: false),
            (step: .update, isEmpty: true)
        ],
        [NetWorthIntroAction.next, .next, .done, .add]
    ))
    func primaryActionFollowsStepAndEmptiness(
        _ input: (step: NetWorthIntroStep, isEmpty: Bool),
        expected: NetWorthIntroAction
    ) {
        #expect(NetWorthIntroAction.primaryAction(step: input.step, isEmpty: input.isEmpty) == expected)
    }

    @MainActor
    @Test func outcomesMapToTheSharedContract() {
        // The final button, then the sheet disappears and reports a skip: it must not send a second event.
        let completed = stepGuideEmissions(
            source: .auto, outcomes: [NetWorthIntroOutcome.completed(.add), .skipped(.update)]
        ).sent
        #expect(completed.map(\.event) == [.netWorthIntroViewed, .netWorthIntroCompleted])
        #expect(completed.first?.properties as? [String: String] == ["source": "auto"])
        #expect(completed.last?.properties as? [String: String] == ["source": "auto", "action": "add_asset"])
        #expect(NetWorthIntroOutcome.completed(.done).details as? [String: String] == ["action": "close"])

        let skipped = stepGuideEmissions(source: .help, outcomes: [NetWorthIntroOutcome.skipped(.netWorth)]).sent
        #expect(skipped.map(\.event) == [.netWorthIntroViewed, .netWorthIntroSkipped])
        #expect(skipped.last?.properties.count == 2)
        #expect(skipped.last?.properties["step"] as? Int == 1)
        #expect(skipped.last?.properties["source"] as? String == "help")
    }

    @Test func sceneDurationCoversTheLastBeat() {
        #expect(IntroTimeline.sceneDuration(step: 2) == StepGuideNavigation.sceneDuration(lastBeat: 11))
        #expect(IntroTimeline.lastBeats == [3, 4, UpdateScene.Beat.balances])
    }
}
