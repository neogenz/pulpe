@testable import Pulpe
import Testing

@MainActor
struct ReconcileValuesNoticeTests {
    @Test("the first comparison decides once", arguments: [
        (true, true as Bool?, ReconcileValuesNoticeGate.Outcome.none),
        (true, nil, .none),
        (false, nil, .none),
        (false, false, .mark),
        (false, true, .show),
    ])
    func outcome(hasSeen: Bool, followedBefore: Bool?, expected: ReconcileValuesNoticeGate.Outcome) {
        #expect(ReconcileValuesNoticeGate.outcome(hasSeen: hasSeen, followedBefore: followedBefore) == expected)
    }

    private func makeFlow(_ accounts: [Asset]?) -> ReconcileAccountsFlow {
        ReconcileAccountsFlow(
            budgetId: "b",
            entryName: "Écart avec mes comptes",
            createTransaction: { _ in throw CancellationError() },
            onAdjustmentCreated: { _ in },
            onCompleted: { _ in },
            netWorthAccounts: accounts
        )
    }

    @Test func followedBeforeIsNilWithoutAccountsRead() {
        #expect(makeFlow(nil).followedBefore == nil)
    }

    @Test func followedBeforeIsTrueWithAFollowedAccount() {
        let accounts = [
            TestDataFactory.makeAsset(id: "a1", inPulpe: true),
            TestDataFactory.makeAsset(id: "a2"),
        ]
        #expect(makeFlow(accounts).followedBefore == true)
    }

    @Test func followedBeforeIsFalseWhenNoneFollowed() {
        #expect(makeFlow([TestDataFactory.makeAsset(id: "a2")]).followedBefore == false)
    }

    @Test func followedBeforeKeepsTheOpeningAnswerAfterLinkPlan() {
        let flow = makeFlow([TestDataFactory.makeAsset(id: "a2", name: "Courant")])
        let account = TestDataFactory.makeAsset(id: "a2", name: "Courant")
        flow.addAsset(account)
        #expect(!flow.linkPlan.isEmpty)
        #expect(flow.followedBefore == false)
    }
}
