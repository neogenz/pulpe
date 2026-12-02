import Foundation
@testable import Pulpe
import Testing

/// PUL-393 CA3: a transfer line names itself from `transfer.label`, never from the server's French `name`.
@Suite("AssetHistoryLine, transfer")
struct AssetHistoryTransferTests {
    private let now = TransferFixtures.date("2026-11-24T10:00:00Z")

    private func entry(
        _ kind: AssetTransfer.Label.Kind,
        name: String?,
        vowel: Bool = false,
        supersededAt: Date? = nil
    ) -> AssetHistoryEntry {
        let transfer = AssetTransfer(
            id: "t1", fromAssetId: "cc", toAssetId: "revolut", amount: 600,
            transferredAt: TransferFixtures.now, isCreation: kind == .creation,
            label: AssetTransfer.Label(kind: kind, name: name, nameStartsWithVowel: vowel)
        )
        return AssetHistoryEntry(sourceId: "t1", at: TransferFixtures.now, kind: .movement(
            name: "NOM DU SERVEUR", effect: -600, supersededAt: supersededAt, transfer: transfer
        ))
    }

    private func title(_ entry: AssetHistoryEntry, _ language: SupportedLocale = .fr) -> String {
        AssetHistoryLine(entry, currency: .chf, now: now, language: language).title
    }

    @Test("« Virement vers Revolut » in French, « Transfer to Revolut » in English, never the server name")
    func labelOfATransferOut() {
        let line = entry(.to, name: "Revolut")

        #expect(title(line) == "Virement vers Revolut")
        #expect(title(line, .en) == "Transfer to Revolut")
        #expect(title(line, .de) == "Überweisung an Revolut")
        #expect(title(line, .it) == "Bonifico verso Revolut")
    }

    @Test("the elided French forms follow nameStartsWithVowel, the other languages keep one text")
    func elision() {
        let from = entry(.from, name: "Épargne", vowel: true)
        let opening = entry(.creation, name: "Épargne", vowel: true)

        #expect(title(from) == "Virement d'Épargne")
        #expect(title(entry(.from, name: "Compte courant")) == "Virement de Compte courant")
        #expect(title(opening) == "Création d'Épargne")
        #expect(title(entry(.creation, name: "Chantier Martin")) == "Création de Chantier Martin")
        #expect(title(from, .en) == "Transfer from Épargne")
        #expect(title(opening, .en) == "Opening of Épargne")
        #expect(title(opening, .de) == "Eröffnung von Épargne")
        #expect(title(opening, .it) == "Apertura di Épargne")
    }

    @Test("a deleted account reads one of the three fixed texts")
    func deletedAccount() {
        #expect(title(entry(.to, name: nil)) == "Virement vers un compte supprimé")
        #expect(title(entry(.from, name: nil)) == "Virement d'un compte supprimé")
        #expect(title(entry(.creation, name: nil)) == "Création d'un compte supprimé")
        #expect(title(entry(.to, name: nil), .en) == "Transfer to a deleted account")
    }

    @Test("a transfer line is tappable and says so, a plain movement stays inert")
    func tappable() {
        let transfer = AssetHistoryLine(entry(.creation, name: "Chantier Martin"), currency: .chf, now: now)
        let plain = AssetHistoryLine(
            AssetHistoryEntry(sourceId: "m", at: TransferFixtures.now, kind: .movement(
                name: "Courses", effect: -80, supersededAt: nil
            )),
            currency: .chf, now: now
        )

        #expect(transfer.transfer?.id == "t1")
        #expect(transfer.accessibilityLabel(amountsHidden: true).hasPrefix("Virement, Création de Chantier Martin"))
        #expect(plain.transfer == nil)
    }

    @Test("a transfer already held by a later entry keeps the legend")
    func superseded() {
        let held = entry(.to, name: "Revolut", supersededAt: TransferFixtures.date("2026-11-11T08:00:00Z"))
        let line = AssetHistoryLine(held, currency: .chf, now: now)

        #expect(line.isSuperseded)
        #expect(line.legend == "Déjà compris dans ta saisie du 11 novembre")
    }
}
