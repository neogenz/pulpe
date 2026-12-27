import Foundation
@testable import Pulpe
import Testing

/// What a « Mon patrimoine » row does since it opens the element's detail.
@Suite("NetWorthAssetRow behaviour")
@MainActor
struct NetWorthAssetRowTests {
    private static let active = TestDataFactory.makeAsset(id: "cc", name: "Compte courant")
    private static let archived = TestDataFactory.makeAsset(id: "old", name: "Ancien compte", archivedAt: Date())

    @Test("tapping an active row pushes its detail on the Patrimoine stack")
    func tapOpensTheDetail() {
        let appState = AppState()
        appState.selectedTab = .netWorth

        #expect(Self.active.opensDetail)
        appState.pushOnActiveStack(NetWorthDestination.asset(id: Self.active.id))

        #expect(appState.netWorthPath.count == 1)
    }

    @Test("a separated account carries the badge, and the others do not")
    func separatedBadge() {
        let chantier = TestDataFactory.makeAsset(id: "chantier", name: "Chantier Dupont", separatedFromBudget: true)

        #expect(chantier.badges == [.separated])
        #expect(Self.active.badges.isEmpty)
    }

    @Test("the menu keeps Modifier, Archiver and Supprimer")
    func menuKeepsItsEntries() {
        #expect(Self.active.rowMenuEntries(offersDefault: false) == [.edit, .archive, .delete])
        #expect(Self.active.rowMenuEntries(offersDefault: true) == [.edit, .toggleDefault, .archive, .delete])
    }

    @Test("an archived row opens nothing and its menu only unarchives or deletes")
    func archivedRowIsInert() {
        #expect(!Self.archived.opensDetail)
        #expect(Self.archived.rowMenuEntries(offersDefault: false) == [.unarchive, .delete])
    }

    @Test("« Noter un virement » follows « Modifier » in the menu, before the default entry")
    func transferEntryFollowsEdit() {
        #expect(Self.active.rowMenuEntries(offersDefault: false, offersTransfer: true)
            == [.edit, .transfer, .archive, .delete])
        #expect(Self.active.rowMenuEntries(offersDefault: true, offersTransfer: true)
            == [.edit, .transfer, .toggleDefault, .archive, .delete])
        #expect(Self.active.rowMenuEntries(offersDefault: false) == [.edit, .archive, .delete])
    }

    @Test("an archived row never offers a transfer")
    func archivedRowHasNoTransferEntry() {
        #expect(Self.archived.rowMenuEntries(offersDefault: false, offersTransfer: true) == [.unarchive, .delete])
    }

    @Test("offered where the shared rule says, absent on debt, archived, other currency")
    func transferOfferComesFromTheSharedRule() {
        let book = TransferFixtures.book
        func offered(_ account: Asset) -> Bool { AccountSides.offersTransfer(book, accountId: account.id) }

        #expect([TransferFixtures.courant, TransferFixtures.revolut, TransferFixtures.dupont, TransferFixtures.martin]
            .allSatisfy(offered))
        #expect(!offered(TransferFixtures.credit))
        #expect(!offered(TransferFixtures.ancien))
        #expect(!offered(TransferFixtures.lyon))
        // Chantier Dupont is CHF: it keeps the action even when Revolut and Martin are gone.
        #expect(AccountSides.offersTransfer(
            [TransferFixtures.courant, TransferFixtures.dupont], accountId: TransferFixtures.courant.id
        ))
    }
}
