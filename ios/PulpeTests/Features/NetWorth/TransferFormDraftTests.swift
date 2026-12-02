import Foundation
@testable import Pulpe
import Testing

/// PUL-393, the transfer form on the shared case set: « Compte courant » 5 000, « Revolut » 200.
@Suite("TransferFormDraft")
struct TransferFormDraftTests {
    private typealias Fixtures = TransferFixtures

    private let now = Fixtures.now
    private let calendar = Fixtures.zurich

    private func newDraft(
        from id: String = "compte-courant", accounts: [Asset] = Fixtures.book
    ) -> TransferFormDraft {
        TransferFormDraft(from: id, accounts: accounts, now: now)
    }

    private func effect(
        _ draft: TransferFormDraft, accounts: [Asset] = Fixtures.book, removing: Bool = false
    ) -> MovementEffect? {
        MovementEffect.transfer(
            accounts: accounts, rates: Fixtures.rates, baseCurrency: .chf,
            before: draft.storedItem,
            after: removing ? nil : draft.item(now: now, calendar: calendar)
        )
    }

    private func figures(_ effect: MovementEffect?) -> [String] {
        (effect?.accounts ?? []).map { "\($0.name) \($0.before) \($0.after)" }
    }

    @Test("CA1, CA2: from the account, « Vers » starts on the only other one and 600 moves both")
    func ca2_newTransfer() throws {
        var draft = newDraft()
        draft.amount = 600

        #expect(draft.fromId == "compte-courant")
        #expect(draft.toId == "revolut")
        #expect(draft.canSubmit(accounts: Fixtures.book, now: now, calendar: calendar))
        #expect(figures(effect(draft)) == ["Compte courant 5000 4400", "Revolut 200 800"])
        let body = try #require(draft.createBody(now: now, calendar: calendar))
        #expect(body == AssetTransferCreate(
            fromAssetId: "compte-courant", toAssetId: "revolut", amount: 600, transferredAt: nil
        ))
    }

    @Test("CA4: picking « Vers » as « De » swaps them, and the hint says why Chantier Dupont is missing")
    func ca4_swap() {
        var draft = newDraft()
        draft.selectFrom("revolut", accounts: Fixtures.book)

        #expect(draft.fromId == "revolut")
        #expect(draft.toId == "compte-courant")
        let hint = newDraft().toHint(accounts: Fixtures.book, language: .fr)
        #expect(hint?.hasPrefix("Les comptes séparés du budget ne sont pas proposés.") == true)
        #expect(hint?.contains("ajoute dans ton budget une dépense ou une épargne versée sur ce compte") == true)
    }

    @Test("CA5: nothing to offer reads « Aucun compte possible » and the form cannot be submitted")
    func ca5_noAccountPossible() {
        let alone = [Fixtures.courant, Fixtures.dupont, Fixtures.lyon]
        var draft = newDraft(accounts: alone)
        draft.amount = 600

        #expect(draft.toId == nil)
        #expect(!draft.canSubmit(accounts: alone, now: now, calendar: calendar))
        #expect(draft.createBody(now: now, calendar: calendar) == nil)
        #expect(draft.toHint(accounts: alone, language: .fr)?.hasPrefix("Les comptes séparés") == true)
    }

    @Test("CA6: from a separated account, the hint names it and offers an income")
    func ca6_hintFromSeparated() {
        let draft = newDraft(from: "chantier-dupont")

        #expect(draft.toId == "chantier-martin")
        #expect(draft.toHint(accounts: Fixtures.book, language: .fr)
            == "Les comptes de ton budget ne sont pas proposés. Pour ramener cet argent dans ton budget, "
            + "ajoute un revenu tiré de Chantier Dupont.")
    }

    @Test("CA6: the income hint elides before a vowel, not before y")
    func ca6_hintElision() {
        func hint(_ name: String) -> String? {
            let from = TestDataFactory.makeAsset(id: "sep", name: name, separatedFromBudget: true)
            let other = TestDataFactory.makeAsset(id: "bud", name: "Budget", separatedFromBudget: false)
            return TransferFormDraft(from: "sep", accounts: [from, other], now: now)
                .toHint(accounts: [from, other], language: .fr)
        }
        #expect(hint("Épargne projet")?.hasSuffix("ajoute un revenu tiré d'Épargne projet.") == true)
        #expect(hint("Yuh")?.hasSuffix("ajoute un revenu tiré de Yuh.") == true)
    }

    @Test("CA7: another currency is never offered, and the hint says so")
    func ca7_otherCurrency() {
        let draft = newDraft(from: "chantier-lyon")

        #expect(draft.toId == nil)
        #expect(draft.toHint(accounts: Fixtures.book, language: .fr) == "Aucun autre compte en EUR.")
        #expect(draft.toHint(accounts: Fixtures.book, language: .en) == "No other account in EUR.")
    }

    @Test("CA8: editing the amount sends the amount alone, and announces 4 400 → 4 300")
    func ca8_editAmount() {
        let books = [
            Fixtures.account("compte-courant", "Compte courant", latestValue: 4400),
            Fixtures.account("revolut", "Revolut", latestValue: 800, recordedAt: Fixtures.date("2026-11-11T08:00:00Z")),
        ]
        var draft = TransferFormDraft(
            editing: Fixtures.stored(600, from: "compte-courant", to: "revolut")
        )
        #expect(draft.updateBody(now: now, calendar: calendar) == nil)

        draft.amount = 700

        #expect(draft.updateBody(now: now, calendar: calendar) == AssetTransferUpdate(amount: 700))
        #expect(figures(effect(draft, accounts: books)) == ["Compte courant 4400 4300", "Revolut 800 900"])
    }

    @Test("CA9: removing a transfer gives the money back, 4 300 → 5 000 and 900 → 200")
    func ca9_delete() {
        let books = [
            Fixtures.account("compte-courant", "Compte courant", latestValue: 4300),
            Fixtures.account("revolut", "Revolut", latestValue: 900, recordedAt: Fixtures.date("2026-11-11T08:00:00Z")),
        ]
        let draft = TransferFormDraft(
            editing: Fixtures.stored(700, from: "compte-courant", to: "revolut")
        )

        #expect(figures(effect(draft, accounts: books, removing: true))
            == ["Compte courant 4300 5000", "Revolut 900 200"])
        #expect(draft.deleteQuestion(language: .fr) == "Supprimer ce virement ?")
        #expect(draft.deleteTitle(language: .fr) == "Supprimer le virement")
    }

    @Test("CA10: a past day sends the start of that day, and Revolut reads « déjà compris »")
    func ca10_pastDay() throws {
        var draft = newDraft()
        draft.amount = 600
        draft.day = Fixtures.date("2026-11-10T12:00:00Z")

        let body = try #require(draft.createBody(now: now, calendar: calendar))
        #expect(body.transferredAt == Fixtures.date("2026-11-09T23:00:00Z"))

        draft.day = Fixtures.date("2026-11-11T12:00:00Z")
        let line = try #require(effect(draft)?.accounts.last)
        #expect(line.accountId == "revolut")
        #expect(line.before == line.after)
        #expect(line.includedIn == Fixtures.date("2026-11-11T08:00:00Z"))
    }

    @Test("CA10: tomorrow cannot be submitted, and the date picker stops at today")
    func ca10_futureDay() {
        var draft = newDraft()
        draft.amount = 600
        draft.day = Fixtures.date("2026-11-13T12:00:00Z")

        #expect(!draft.canSubmit(accounts: Fixtures.book, now: now, calendar: calendar))
        #expect(TransferFormDraft.dayRange(now: now).upperBound == now)
    }

    @Test("CA10: an edit sends the day only when it changed, null for today")
    func ca10_editDay() {
        let past = Fixtures.stored(
            600, from: "compte-courant", to: "revolut", at: Fixtures.date("2026-11-09T23:00:00Z")
        )
        var draft = TransferFormDraft(editing: past)
        draft.day = Fixtures.date("2026-11-10T15:00:00Z")
        #expect(draft.updateBody(now: now, calendar: calendar) == nil)

        draft.day = now
        #expect(draft.updateBody(now: now, calendar: calendar) == AssetTransferUpdate(transferredAt: .some(nil)))

        draft.day = Fixtures.date("2026-11-11T12:00:00Z")
        #expect(draft.updateBody(now: now, calendar: calendar)
            == AssetTransferUpdate(transferredAt: .some(Fixtures.date("2026-11-10T23:00:00Z"))))
    }

    @Test("CA11: a changed « De » re-checks the pair, the stored « Vers » counts only for the stored « De »")
    func changedFromRechecksTheTarget() {
        var draft = TransferFormDraft(
            editing: Fixtures.stored(600, from: "compte-courant", to: "revolut")
        )
        draft.selectFrom("chantier-dupont", accounts: Fixtures.book)

        #expect(draft.toId == "chantier-martin")
        let update = draft.updateBody(now: now, calendar: calendar)
        #expect(update == AssetTransferUpdate(fromAssetId: "chantier-dupont", toAssetId: "chantier-martin"))
    }

    @Test("CA14: a creation line edits its amount alone and announces 2 000 → 1 500, 3 000 → 3 500")
    func ca14_creationLine() {
        let books = [
            Fixtures.account("compte-courant", "Compte courant", latestValue: 2000),
            Fixtures.martin,
        ]
        let line = Fixtures.stored(
            3000, from: "compte-courant", to: "chantier-martin", at: Fixtures.martin.latestRecordedAt, isCreation: true
        )
        var draft = TransferFormDraft(editing: line)
        draft.amount = 3500
        draft.selectFrom("revolut", accounts: Fixtures.book)
        draft.day = Fixtures.date("2026-11-01T12:00:00Z")

        #expect(draft.isCreationLine)
        #expect(draft.fromId == "compte-courant")
        #expect(draft.updateBody(now: now, calendar: calendar) == AssetTransferUpdate(amount: 3500))
        #expect(figures(effect(draft, accounts: books))
            == ["Compte courant 2000 1500", "Chantier Martin 3000 3500"])
    }

    @Test("CA15: deleting a creation line reads « Supprimer la ligne » and gives 2 000 → 5 000, 3 000 → 0")
    func ca15_deleteCreationLine() {
        let books = [
            Fixtures.account("compte-courant", "Compte courant", latestValue: 2000),
            Fixtures.martin,
        ]
        let line = Fixtures.stored(
            3000, from: "compte-courant", to: "chantier-martin", at: Fixtures.martin.latestRecordedAt, isCreation: true
        )
        let draft = TransferFormDraft(editing: line)

        #expect(draft.deleteTitle(language: .fr) == "Supprimer la ligne")
        #expect(draft.deleteQuestion(language: .fr) == "Supprimer cette ligne ?")
        #expect(figures(effect(draft, accounts: books, removing: true))
            == ["Compte courant 2000 5000", "Chantier Martin 3000 0"])
    }

    @Test("a transfer whose other account was deleted keeps amount, date and delete, and locks the accounts")
    func deletedAccountLocksTheAccounts() {
        var draft = TransferFormDraft(editing: Fixtures.stored(600, from: "compte-courant", to: nil))

        #expect(draft.hasDeletedAccount)
        #expect(draft.canSubmit(accounts: Fixtures.book, now: now, calendar: calendar))
        draft.selectFrom("revolut", accounts: Fixtures.book)
        #expect(draft.fromId == "compte-courant")
        draft.amount = 650
        #expect(draft.updateBody(now: now, calendar: calendar) == AssetTransferUpdate(amount: 650))
    }

    @Test("the form title is the creation label for a creation line, else the plain titles")
    func titles() {
        let label = AssetTransfer.Label(kind: .creation, name: "Chantier Martin", nameStartsWithVowel: false)
        let line = Fixtures.stored(3000, from: "compte-courant", to: "chantier-martin", isCreation: true, label: label)

        #expect(TransferFormDraft(editing: line).title(language: .fr) == "Création de Chantier Martin")
        #expect(newDraft().title(language: .fr) == "Noter un virement")
        let plain = Fixtures.stored(600, from: "compte-courant", to: "revolut")
        #expect(TransferFormDraft(editing: plain).title(language: .fr) == "Modifier le virement")
        #expect(newDraft().title(language: .en) == "Record a transfer")
    }
}
