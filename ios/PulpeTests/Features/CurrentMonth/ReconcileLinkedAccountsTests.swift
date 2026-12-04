import Foundation
@testable import Pulpe
import Testing

/// The Test Scope of the web `reconcile-account-links.spec.ts`, plus the write on completion.
@MainActor
struct ReconcileLinkedAccountsTests {
    private let bcge = TestDataFactory.makeAsset(id: "bcge", name: "BCGE", inPulpe: true)
    private let revolut = TestDataFactory.makeAsset(id: "revolut", name: "Revolut")
    private let card = TestDataFactory.makeAsset(id: "card", name: "Carte", direction: .owe)

    // MARK: - Rows

    @Test func followedAccountsSeedOneRowEach_theOthersWaitInTheAddSheet() {
        let flow = makeFlow([bcge, revolut, card])

        #expect(flow.accounts.map(\.label) == ["BCGE"])
        #expect(flow.accounts[0].amountText.isEmpty)
        #expect(flow.asset(id: flow.accounts[0].id)?.id == "bcge")
        #expect(flow.linksToNetWorth)
        #expect(flow.linkPlan.isEmpty)
        #expect(flow.addableAssets(excluding: []).map(\.id) == ["revolut", "card"])
    }

    @Test func aFollowedDebtOpensOnTheOwingSide() {
        let flow = makeFlow([card.followed])

        #expect(flow.accounts.map(\.isOwed) == [true])
        #expect(flow.hasOwedRow)
    }

    @Test func monPatrimoineOff_hasFreeRowsOnly_andWritesNothing() {
        let flow = makeFlow(nil)
        flow.accounts[0].amountText = "100"
        flow.accounts[0].label = "Neon"

        #expect(flow.accounts.count == 1)
        #expect(!flow.linksToNetWorth)
        #expect(flow.addableAssets(excluding: []).isEmpty)
        #expect(flow.linkPlan.isEmpty)
    }

    @Test func anItemInTheListOrFedBySavings_isNotOffered() {
        let flow = makeFlow([bcge, revolut, card])
        flow.addAsset(revolut)

        #expect(flow.addableAssets(excluding: ["card"]).isEmpty)
        #expect(flow.addableAssets(excluding: []).map(\.id) == ["card"])
    }

    @Test func onlyASavingPrevisionHidesItsItem() {
        let checking = ReconciliationChecking(
            items: [], transactions: [],
            budgetLines: [
                makeLine(id: "l1", kind: .saving, assetId: "bcge"),
                makeLine(id: "l2", kind: .expense, assetId: "revolut"),
                makeLine(id: "l3", kind: .saving, assetId: nil),
            ],
            syncingTransactionIds: [], syncingBudgetLineIds: [], toggle: { _ in false }
        )

        #expect(checking.savingAssetIds == ["bcge"])
    }

    // MARK: - Plan

    @Test func addingAnItem_followsIt() {
        let flow = makeFlow([bcge, revolut])
        flow.accounts[0].amountText = "12300"
        let added = flow.addAsset(revolut)
        flow.accounts[1].amountText = "50"

        #expect(flow.accounts[1].label == "Revolut")
        #expect(flow.assetIds[added] == "revolut")
        #expect(flow.linkPlan == .init(links: ["revolut"]))
    }

    @Test func aFreeRow_writesNothingToMonPatrimoine() {
        let flow = makeFlow([bcge])
        flow.addFreeAccount(isOwed: false)
        flow.accounts[1].label = "Enveloppe"
        flow.accounts[1].amountText = "40"

        #expect(flow.linkPlan.isEmpty)
        #expect(flow.freeAccountEntries == [.init(name: "Enveloppe", isOwed: false)])
    }

    @Test func removingAFollowedRow_stopsFollowingIt() {
        let flow = makeFlow([bcge, revolut])
        flow.addAsset(revolut)
        flow.accounts[1].amountText = "50"

        flow.removeAccount(id: flow.accounts[0].id)

        #expect(flow.accounts.map(\.label) == ["Revolut"])
        #expect(flow.linkPlan == .init(links: ["revolut"], unlinks: ["bcge"]))
    }

    @Test func aTypedBalance_isNeverPartOfThePlan() {
        let flow = makeFlow([card.followed])
        flow.accounts[0].amountText = "800"

        #expect(flow.linkPlan.isEmpty)
    }

    @Test func anItemGoneDuringTheLock_comesBackAsAFreeRow_andIsNotWritten() throws {
        let typed = makeFlow([bcge, revolut.followed])
        typed.accounts[0].amountText = "3000"
        typed.accounts[1].amountText = "500"
        let draft = try #require(typed.draft)

        // Revolut was deleted on another device while the app was locked.
        let restored = makeFlow([bcge], restoring: draft)

        #expect(restored.accounts.map(\.label) == ["BCGE", "Revolut"])
        #expect(restored.accounts.map(\.amountText) == ["3000", "500"])
        #expect(restored.asset(id: restored.accounts[1].id) == nil)
        #expect(restored.linkPlan.isEmpty)

        // Unread, nothing is known gone: both rows stay linked, so no name is kept as a free one.
        #expect(makeFlow(nil, restoring: draft).freeAccountEntries.isEmpty)
    }

    // MARK: - Write

    @Test func completion_linksThenUnlinks_andRecordsNoBalance() async {
        let service = MockAssetService()
        let flow = makeFlow([bcge, revolut])
        flow.addAsset(revolut)
        flow.removeAccount(id: flow.accounts[0].id)
        flow.accounts[0].amountText = "100"
        _ = flow.finishWithoutEntry(of: "b")

        await flow.applyAccountLinks(into: AssetStore(service: service), toastManager: ToastManager())

        #expect(service.calls == ["update", "update", "get"])
        #expect(service.updates == [
            "revolut": AssetUpdate(inPulpe: true), "bcge": AssetUpdate(inPulpe: false),
        ])
    }

    @Test func applyAccountLinks_writesOnceWhenCalledTwice() async {
        let service = MockAssetService()
        let store = AssetStore(service: service)
        let flow = makeFlow([bcge, revolut])
        flow.addAsset(revolut)
        _ = flow.finishWithoutEntry(of: "b")

        await flow.applyAccountLinks(into: store, toastManager: ToastManager())
        await flow.applyAccountLinks(into: store, toastManager: ToastManager())

        #expect(service.calls == ["update", "get"])
    }

    @Test func refusedLink_showsItsOwnToast() async {
        let service = MockAssetService()
        service.updateError = APIError.assetCreateFailed
        let toast = ToastManager()
        let flow = makeFlow([bcge, revolut])
        flow.accounts[0].amountText = "40"
        flow.addAsset(revolut)
        flow.accounts[1].amountText = "60"
        _ = flow.finishWithoutEntry(of: "b")

        await flow.applyAccountLinks(into: AssetStore(service: service), toastManager: toast)

        #expect(service.calls == ["update", "get"])
        #expect(toast.currentToast?.type == .error)
    }

    @Test func dismiss_writesNothing() async {
        let service = MockAssetService()
        let flow = makeFlow([bcge, revolut])
        flow.accounts[0].amountText = "100"

        await flow.applyAccountLinks(
            into: AssetStore(service: service), toastManager: ToastManager()
        )

        #expect(service.calls.isEmpty)
    }

    @Test func failure_showsToast_andKeepsTheCompletedFlow() async {
        let service = MockAssetService()
        service.updateError = APIError.assetCreateFailed
        let toast = ToastManager()
        let flow = makeFlow([bcge, revolut])
        flow.addAsset(revolut)
        _ = flow.finishWithoutEntry(of: "b")

        await flow.applyAccountLinks(into: AssetStore(service: service), toastManager: toast)

        #expect(toast.currentToast?.type == .error)
        #expect(flow.isCompleted)
    }

    // MARK: - Separated accounts (PUL-391)

    private let chantier = TestDataFactory.makeAsset(
        id: "chantier", name: "Chantier Dupont", inPulpe: true, latestValue: 20000, separatedFromBudget: true
    )
    private let commun = TestDataFactory.makeAsset(
        id: "commun", name: "Compte commun", latestValue: 3000, separatedFromBudget: true
    )

    @Test func theGateListsASeparatedAccountOnlyAsAChoice_neverAsABalanceLine() {
        let choices = AccountSides.accountChoices(
            [bcge, card, chantier, commun], request: .reconcile(currency: .chf)
        )
        let flow = makeFlow(choices.own + choices.owe, separated: choices.separated)

        #expect(flow.accounts.map(\.label) == ["BCGE"])
        #expect(flow.addableAssets(excluding: []).map(\.id) == ["card"])
        #expect(flow.separatedAccounts.map(\.id) == ["chantier", "commun"])
        #expect(flow.chosenSeparatedIds.isEmpty)
    }

    @Test func aChosenAccount_survivesTheLock_butNotTheNextComparison() throws {
        let flow = makeFlow([bcge], separated: [chantier, commun])
        flow.toggleSeparated(id: "chantier")
        let draft = try #require(flow.draft)

        #expect(makeFlow([bcge], separated: [chantier, commun], restoring: draft).chosenSeparated.map(\.id)
            == ["chantier"])
        #expect(makeFlow([bcge], separated: [chantier, commun]).chosenSeparatedIds.isEmpty)
        // Archived or put back in the budget during the lock: it drops out.
        #expect(makeFlow([bcge], separated: [commun], restoring: draft).chosenSeparatedIds.isEmpty)
    }

    @Test func theChoices_surviveASecondLock_whenTheListCouldNotBeReadInBetween() throws {
        let flow = makeFlow([bcge], separated: [chantier, commun])
        flow.toggleSeparated(id: "chantier")
        let firstLock = try #require(flow.draft)

        // The read after the unlock failed: no separated account is known when the app locks again.
        let unread = makeFlow([bcge], separated: [], restoring: firstLock)
        let secondLock = try #require(unread.draft)

        #expect(makeFlow([bcge], separated: [chantier, commun], restoring: secondLock).chosenSeparatedIds
            == ["chantier"])
    }

    @Test func choosingTwice_unchooses() {
        let flow = makeFlow([bcge], separated: [chantier])

        flow.toggleSeparated(id: "chantier")
        flow.toggleSeparated(id: "chantier")

        #expect(flow.chosenSeparatedIds.isEmpty)
    }

    private func makeLine(id: String, kind: TransactionKind, assetId: String?) -> BudgetLine {
        BudgetLine(
            id: id, budgetId: "b", templateLineId: nil, savingsGoalId: nil, name: id, amount: 100,
            kind: kind, recurrence: .fixed, isManuallyAdjusted: false, checkedAt: nil,
            createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate, assetId: assetId
        )
    }

    private func makeFlow(
        _ accounts: [Asset]?,
        separated: [Asset] = [],
        restoring draft: ReconcileAccountsFlow.Draft? = nil
    ) -> ReconcileAccountsFlow {
        ReconcileAccountsFlow(
            budgetId: "b",
            entryName: "Écart avec mes comptes",
            createTransaction: { _ in throw CancellationError() },
            onAdjustmentCreated: { _ in },
            onCompleted: { _ in },
            netWorthAccounts: accounts,
            separatedAccounts: separated,
            restoring: draft
        )
    }
}

private extension Asset {
    /// The same item, followed in Pulpe.
    var followed: Asset {
        TestDataFactory.makeAsset(id: id, categoryId: categoryId, name: name, direction: direction, inPulpe: true)
    }
}
