import Foundation
@testable import Pulpe
import Testing

/// What a followed account's typed amount checks among the separated accounts (PUL-388).
@MainActor
struct ReconcileHeldRowsTests {
    private static let now = Date(timeIntervalSince1970: 1_790_000_000)
    private static let pro = TestDataFactory.makeAsset(id: "pro", name: "Compte pro", inPulpe: true, latestValue: 5000)
    private static let chantier = TestDataFactory.makeAsset(
        id: "chantier", name: "Chantier Dupont", latestValue: 20000, separatedFromBudget: true,
        holdingAccountId: "pro"
    )
    private static let commun = TestDataFactory.makeAsset(
        id: "commun", name: "Compte commun", latestValue: 3000, separatedFromBudget: true
    )

    private func makeHoldingFlow(restoring draft: ReconcileAccountsFlow.Draft? = nil) -> ReconcileAccountsFlow {
        ReconcileAccountsFlow(
            budgetId: "budget-current", entryName: "Écart avec mes comptes",
            createTransaction: { _ in throw CancellationError() }, onAdjustmentCreated: { _ in },
            onCompleted: { _ in }, netWorthAccounts: [Self.pro], separatedAccounts: [Self.chantier, Self.commun],
            restoring: draft, now: { Self.now }
        )
    }

    private static let revolut = TestDataFactory.makeAsset(
        id: "revolut", name: "Revolut", inPulpe: true, latestValue: 200
    )

    @Test("an empty row checks nothing; a valid amount on Compte pro checks Chantier, clearing it unchecks again")
    func rowAmount_drivesTheAutomaticChoice() throws {
        let flow = makeHoldingFlow()
        #expect(flow.chosenSeparatedIds.isEmpty)

        flow.accounts[0].amountText = "25000"
        #expect(flow.chosenSeparatedIds == ["chantier"])
        flow.compare()
        let comparison = try #require(flow.comparison(realizedBalance: 5000, lines: [], transactions: []))
        #expect(comparison.gap == 0)
        #expect(comparison.deductions.map(\.name) == ["Chantier Dupont"])

        flow.accounts[0].amountText = ""
        #expect(flow.chosenSeparatedIds.isEmpty)
    }

    @Test("with Compte pro and Revolut followed, only Revolut typed: Chantier Dupont is not chosen")
    func rowAmount_onlyTheTypedRowChecksWhatItHolds() {
        let flow = ReconcileAccountsFlow(
            budgetId: "budget-current", entryName: "Écart avec mes comptes",
            createTransaction: { _ in throw CancellationError() }, onAdjustmentCreated: { _ in },
            onCompleted: { _ in }, netWorthAccounts: [Self.pro, Self.revolut],
            separatedAccounts: [Self.chantier], now: { Self.now }
        )
        flow.accounts[1].amountText = "200"

        #expect(flow.chosenSeparatedIds.isEmpty)
    }

    private static let courant = TestDataFactory.makeAsset(
        id: "courant", name: "Compte courant", inPulpe: true, latestValue: 5000
    )

    private func makeFlowWithCourant(restoring draft: ReconcileAccountsFlow.Draft? = nil) -> ReconcileAccountsFlow {
        ReconcileAccountsFlow(
            budgetId: "budget-current", entryName: "Écart avec mes comptes",
            createTransaction: { _ in throw CancellationError() }, onAdjustmentCreated: { _ in },
            onCompleted: { _ in }, netWorthAccounts: [Self.pro, Self.courant],
            separatedAccounts: [Self.chantier, Self.commun], restoring: draft, now: { Self.now }
        )
    }

    @Test("a choice made by hand redraws the list at once")
    func manualChoice_notifiesTheScreen() {
        let flow = makeHoldingFlow()
        flow.accounts[0].amountText = "25000"
        nonisolated(unsafe) var observerNotified = false
        withObservationTracking {
            _ = flow.chosenSeparatedIds
        } onChange: {
            observerNotified = true
        }

        flow.toggleSeparated(id: "chantier")

        #expect(flow.chosenSeparatedIds.isEmpty)
        #expect(observerNotified, "unchecking Chantier must redraw « Choisir » and the comparison")
    }

    @Test("R1: Compte commun checked by hand stays when Compte pro is typed, with Chantier Dupont")
    func manualChoice_ofAnUnheldAccount_staysWhenAHolderStartsBeingCompared() {
        let flow = makeHoldingFlow()
        flow.toggleSeparated(id: "commun")
        flow.accounts[0].amountText = "22000"

        #expect(flow.chosenSeparatedIds == ["chantier", "commun"])
    }

    @Test("R2: after a change by hand, removing the Compte pro row still unchooses Chantier Dupont")
    func manualChoice_isForgottenWhenItsHolderLeaves() async throws {
        let flow = makeFlowWithCourant()
        flow.accounts[0].amountText = "25000"
        flow.toggleSeparated(id: "chantier")
        #expect(flow.chosenSeparatedIds.isEmpty)
        await flow.take(id: "chantier", reloadSeparated: { nil })
        #expect(flow.chosenSeparatedIds == ["chantier"])

        flow.removeAccount(id: flow.accounts[0].id)
        flow.accounts[0].amountText = "5000"
        #expect(flow.chosenSeparatedIds.isEmpty)
        flow.compare()
        let comparison = try #require(flow.comparison(realizedBalance: 5000, lines: [], transactions: []))
        #expect(comparison.gap == 0)
        #expect(comparison.deductions.isEmpty)
    }

    @Test("R3: unchecked by hand, Chantier Dupont stays unchosen when Compte pro goes from 25000 to 25001")
    func manualChoice_staysWhileTheHolderStaysCompared() {
        let flow = makeHoldingFlow()
        flow.accounts[0].amountText = "25000"
        #expect(flow.chosenSeparatedIds == ["chantier"])
        flow.toggleSeparated(id: "chantier")
        flow.accounts[0].amountText = "25001"

        #expect(flow.chosenSeparatedIds.isEmpty)
    }

    @Test("a lock-time draft restores its chosen set as is, then rows drive it again")
    func draft_restoresItsSetAsIs() throws {
        let flow = makeHoldingFlow()
        flow.accounts[0].amountText = "25000"
        flow.toggleSeparated(id: "chantier")
        let draft = try #require(flow.draft)
        #expect(draft.separatedChoices["chantier"] == false)

        let restored = makeHoldingFlow(restoring: draft)
        #expect(restored.chosenSeparatedIds.isEmpty)
        restored.accounts[0].amountText = ""
        restored.accounts[0].amountText = "25000"
        #expect(restored.chosenSeparatedIds == ["chantier"])
    }

    @Test("only own rows with a valid amount count as balance rows")
    func balanceRowCount_ignoresDebtsAndEmptyRows() {
        let flow = makeHoldingFlow()
        #expect(flow.balanceRowCount == 0)
        flow.accounts[0].amountText = "25000"
        flow.accounts.append(.init(label: "Revolut", amountText: "200"))
        flow.accounts.append(.init(label: "Carte", amountText: "800", isOwed: true))
        flow.accounts.append(.init(label: "Vide"))
        flow.accounts.append(.init(label: "Illisible", amountText: "12x"))

        #expect(flow.balanceRowCount == 2)
    }

    @Test("R4: clearing the Compte pro amount unchooses Chantier Dupont again")
    func rowAmount_clearedUnchoosesAfterBeingTyped() {
        let flow = makeHoldingFlow()
        flow.accounts[0].amountText = "25000"
        #expect(flow.chosenSeparatedIds == ["chantier"])
        flow.accounts[0].amountText = "abc"
        #expect(flow.chosenSeparatedIds.isEmpty)
    }
}
