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

    @Test("a choice made by hand in « Choisir » wins over the amount, and a removed row stops checking")
    func manualChoice_winsOverTheRow() throws {
        let flow = makeHoldingFlow()
        flow.accounts[0].amountText = "25000"
        flow.toggleSeparated(id: "chantier")
        #expect(flow.chosenSeparatedIds.isEmpty)
        flow.accounts[0].amountText = ""
        flow.accounts[0].amountText = "25000"
        #expect(flow.chosenSeparatedIds.isEmpty)

        let other = makeHoldingFlow()
        other.accounts[0].amountText = "25000"
        other.removeAccount(id: try #require(other.accounts.first?.id))
        #expect(other.chosenSeparatedIds.isEmpty)
        other.addAsset(Self.pro)
        other.accounts[0].amountText = "25000"
        #expect(other.chosenSeparatedIds == ["chantier"])
    }

    @Test("once the set is changed by hand, amounts typed or cleared afterwards no longer change it")
    func manualChoice_freezesTheWholeSet() async {
        let flow = makeHoldingFlow()
        flow.accounts[0].amountText = "25000"
        #expect(flow.chosenSeparatedIds == ["chantier"])
        await flow.take(id: "commun", reloadSeparated: { nil })
        flow.accounts[0].amountText = ""
        #expect(flow.chosenSeparatedIds == ["chantier", "commun"])
    }

    @Test("a lock-time draft keeps the user's own choice, never seeded again")
    func draft_keepsItsOwnChoice() throws {
        let flow = makeHoldingFlow()
        flow.accounts[0].amountText = "25000"
        flow.toggleSeparated(id: "chantier")
        let draft = try #require(flow.draft)
        #expect(draft.chosenSeparatedIds.isEmpty)

        #expect(makeHoldingFlow(restoring: draft).chosenSeparatedIds.isEmpty)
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
}
