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
        let twoAccounts = [Fixtures.courant, Fixtures.revolut]
        var draft = newDraft(accounts: twoAccounts)
        draft.amount = 600

        #expect(draft.fromId == "compte-courant")
        #expect(draft.toId == "revolut")
        #expect(draft.canSubmit(accounts: twoAccounts, now: now, calendar: calendar))
        #expect(figures(effect(draft, accounts: twoAccounts)) == ["Compte courant 5000 4400", "Revolut 200 800"])
        let body = try #require(draft.createBody(now: now, calendar: calendar))
        #expect(body == AssetTransferCreate(
            fromAssetId: "compte-courant", toAssetId: "revolut", amount: 600, transferredAt: nil
        ))
    }

    @Test("CA4: creation offers both sides with no side-restriction hint, and picking « Vers » as « De » swaps them")
    func ca4_swap() {
        var draft = newDraft()
        draft.selectTo("revolut")
        draft.selectFrom("revolut", accounts: Fixtures.book)

        #expect(draft.fromId == "revolut")
        #expect(draft.toId == "compte-courant")
        #expect(newDraft().toHint(accounts: Fixtures.book, language: .fr) == nil)
    }

    @Test("CA5: with no other account in the same currency, « Vers » is nil and the form cannot be submitted")
    func ca5_noAccountPossible() {
        let alone = [Fixtures.courant, Fixtures.lyon]
        var draft = newDraft(accounts: alone)
        draft.amount = 600

        #expect(draft.toId == nil)
        #expect(!draft.canSubmit(accounts: alone, now: now, calendar: calendar))
        #expect(draft.createBody(now: now, calendar: calendar) == nil)
        #expect(draft.toHint(accounts: alone, language: .fr) == "Aucun autre compte en CHF.")
    }

    @Test("CA6: editing a transfer keeps the same-side hint, including elision for a separated account")
    func ca6_editSideHints() {
        let budgetEdit = TransferFormDraft(
            editing: Fixtures.stored(600, from: "compte-courant", to: "revolut")
        )
        let budgetHint = budgetEdit.toHint(accounts: Fixtures.book, language: .fr)
        #expect(budgetHint?.hasPrefix("Les comptes séparés du budget ne sont pas proposés.") == true)
        #expect(budgetHint?.contains("ajoute dans ton budget une dépense ou une épargne versée sur ce compte") == true)

        let separatedEdit = TransferFormDraft(
            editing: Fixtures.stored(600, from: "chantier-dupont", to: "chantier-martin")
        )
        #expect(separatedEdit.toHint(accounts: Fixtures.book, language: .fr)
            == "Les comptes de ton budget ne sont pas proposés. Pour ramener cet argent dans ton budget, "
            + "ajoute un revenu tiré de Chantier Dupont.")

        func editHint(_ name: String) -> String? {
            let from = TestDataFactory.makeAsset(id: "sep", name: name, separatedFromBudget: true)
            let other = TestDataFactory.makeAsset(id: "bud", name: "Budget", separatedFromBudget: false)
            return TransferFormDraft(editing: Fixtures.stored(100, from: "sep", to: "other"))
                .toHint(accounts: [from, other], language: .fr)
        }
        #expect(editHint("Épargne projet")?.hasSuffix("ajoute un revenu tiré d'Épargne projet.") == true)
        #expect(editHint("Yuh")?.hasSuffix("ajoute un revenu tiré de Yuh.") == true)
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
        draft.selectTo("revolut")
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
        draft.selectTo("revolut")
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

extension TransferFormDraftTests {
    // MARK: - Cross-side (`Budget ↔ Séparé`, PUL-396)

    @Test("PUL-396: Budget → Séparé defaults to saving, prefills description and builds TransactionCreate")
    func crossSideBudgetToSeparated() throws {
        var draft = newDraft(from: "compte-courant")
        draft.selectTo("chantier-dupont")
        draft.amount = 4500

        #expect(draft.isCrossSide(accounts: Fixtures.book))
        #expect(draft.isBudgetToSeparated(accounts: Fixtures.book))
        #expect(draft.effectiveCrossSideKind(accounts: Fixtures.book) == .saving)
        #expect(draft.resolvedDescription(accounts: Fixtures.book, language: .fr) == "Virement vers Chantier Dupont")
        #expect(!draft.canSubmit(accounts: Fixtures.book, now: now, calendar: calendar, targetBudgetId: nil))
        #expect(draft.canSubmit(accounts: Fixtures.book, now: now, calendar: calendar, targetBudgetId: "budget-nov"))

        draft.crossSideKind = .expense
        draft.customDescription = "Versement travaux"
        let body = try #require(draft.crossSideTransactionCreate(
            accounts: Fixtures.book, budgetId: "budget-nov", now: now, calendar: calendar, language: .fr
        ))
        #expect(body.budgetId == "budget-nov")
        #expect(body.name == "Versement travaux")
        #expect(body.amount == 4500)
        #expect(body.kind == .expense)
        #expect(body.accountId == .some("compte-courant"))
        #expect(body.assetId == "chantier-dupont")
        #expect(body.transactionDate == now)
        #expect(body.checkedAt == now)
    }

    @Test("PUL-396: Séparé → Budget creates an income with elided description and aligns past date on startOfDay")
    func crossSideSeparatedToBudget() throws {
        let epargne = TestDataFactory.makeAsset(
            id: "epargne", name: "Épargne projet", latestValue: 10000, separatedFromBudget: true
        )
        let accounts = [Fixtures.courant, epargne]
        var draft = TransferFormDraft(from: "epargne", accounts: accounts, now: now)
        draft.amount = 2000
        draft.day = Fixtures.date("2026-11-10T12:00:00Z")

        #expect(draft.toId == "compte-courant")
        #expect(draft.isCrossSide(accounts: accounts))
        #expect(!draft.isBudgetToSeparated(accounts: accounts))
        #expect(draft.effectiveCrossSideKind(accounts: accounts) == .income)
        #expect(draft.resolvedDescription(accounts: accounts, language: .fr) == "Virement d'Épargne projet")

        let body = try #require(draft.crossSideTransactionCreate(
            accounts: accounts, budgetId: "budget-nov", now: now, calendar: calendar, language: .fr
        ))
        #expect(body.kind == .income)
        #expect(body.accountId == .some("compte-courant"))
        #expect(body.assetId == "epargne")
        #expect(body.transactionDate == Fixtures.date("2026-11-09T23:00:00Z"))
        #expect(body.checkedAt == Fixtures.date("2026-11-09T23:00:00Z"))
    }

    @Test("PUL-396: FX cross-side transfer blocks when rate is missing and attaches FX metadata when converted")
    func crossSideFxConversion() throws {
        let budgetEur = TestDataFactory.makeAsset(
            id: "eur-budget", name: "Compte EUR", currency: .eur, latestValue: 2000, separatedFromBudget: false
        )
        let accounts = [budgetEur, Fixtures.lyon]
        var draft = TransferFormDraft(from: "eur-budget", accounts: accounts, now: now)
        draft.amount = 100

        #expect(!draft.canSubmit(
            accounts: accounts, now: now, calendar: calendar,
            targetBudgetId: "budget-nov", needsFx: true, convertedAmount: nil, hasFxError: true
        ))
        #expect(draft.canSubmit(
            accounts: accounts, now: now, calendar: calendar,
            targetBudgetId: "budget-nov", needsFx: true, convertedAmount: 94, hasFxError: false
        ))

        let conversion = CurrencyConversion(
            convertedAmount: 94, originalAmount: 100, originalCurrency: .eur,
            targetCurrency: .chf, exchangeRate: 0.94
        )
        let body = try #require(draft.crossSideTransactionCreate(
            accounts: accounts, budgetId: "budget-nov", now: now, calendar: calendar,
            conversion: conversion, language: .fr
        ))
        #expect(body.amount == 94)
        #expect(body.originalAmount == 100)
        #expect(body.originalCurrency == .eur)
        #expect(body.targetCurrency == .chf)
        #expect(body.exchangeRate == 0.94)
    }

    @Test("PUL-396: a 100-character account name prefills a 100-character description, and 101 cannot be sent")
    func crossSideDescriptionLength() throws {
        let longName = String(repeating: "P", count: 100)
        let pilier = TestDataFactory.makeAsset(id: "pilier", name: longName, separatedFromBudget: true)
        let accounts = [Fixtures.courant, pilier]
        var draft = TransferFormDraft(from: "compte-courant", accounts: accounts, now: now)
        draft.selectTo("pilier")
        draft.amount = 4500

        let prefill = draft.resolvedDescription(accounts: accounts, language: .fr)
        #expect(prefill.count == TransferFormDraft.descriptionMaxLength)
        #expect(prefill.hasPrefix("Virement vers PPP"))
        #expect(draft.canSubmit(accounts: accounts, now: now, calendar: calendar, targetBudgetId: "budget-nov"))
        let body = try #require(draft.crossSideTransactionCreate(
            accounts: accounts, budgetId: "budget-nov", now: now, calendar: calendar, language: .fr
        ))
        #expect(body.name.count == 100)

        draft.customDescription = String(repeating: "a", count: 101)
        #expect(!draft.canSubmit(accounts: accounts, now: now, calendar: calendar, targetBudgetId: "budget-nov"))
    }

    @Test("PUL-396: a typed description outlives a change of « Vers » or « De », an emptied one comes back")
    func typedDescriptionSurvivesAccountChanges() {
        var draft = newDraft()
        draft.selectTo("chantier-dupont")
        draft.selectTo("chantier-martin")
        #expect(draft.resolvedDescription(accounts: Fixtures.book, language: .fr) == "Virement vers Chantier Martin")

        draft.customDescription = "Rachat LPP"
        draft.selectTo("chantier-dupont")
        draft.selectFrom("compte-courant", accounts: Fixtures.book)

        #expect(draft.resolvedDescription(accounts: Fixtures.book, language: .fr) == "Rachat LPP")

        draft.customDescription = ""
        draft.selectTo("chantier-martin")
        #expect(draft.resolvedDescription(accounts: Fixtures.book, language: .fr) == "Virement vers Chantier Martin")
    }

    @Test("PUL-396: paid on the 25th, the 24 December goes to December and the 26 to January of the next year")
    func targetBudgetAcrossTheYear() {
        let budgets = [
            BudgetSparse(id: "budget-dec", month: 12, year: 2026),
            BudgetSparse(id: "budget-jan", month: 1, year: 2027)
        ]
        var draft = newDraft()

        draft.day = Fixtures.date("2026-12-24T09:00:00Z")
        #expect(draft.targetBudgetId(in: budgets, payDayOfMonth: 25) == "budget-dec")

        draft.day = Fixtures.date("2026-12-26T09:00:00Z")
        #expect(draft.targetBudgetId(in: budgets, payDayOfMonth: 25) == "budget-jan")
    }

    @Test("PUL-396: the description cap never cuts a character in half")
    func cappedDescriptionKeepsWholeCharacters() {
        let typed = String(repeating: "a", count: 99) + "👍"

        #expect(TransferFormDraft.cappedDescription(typed) == String(repeating: "a", count: 99))
        #expect(TransferFormDraft.cappedDescription("Loyer") == "Loyer")
    }
}

extension TransferFormDraftTests {
    // MARK: - Swap and « Compté dans » (PUL-409)

    @Test("PUL-409: swapping puts « Vers » in « De » and the old « De » in « Vers » through the existing rule")
    func swap_twoAccounts_exchangesThem() {
        var draft = newDraft()
        draft.selectTo("revolut")
        #expect(draft.canSwap(accounts: Fixtures.book))

        draft.swapAccounts(accounts: Fixtures.book)

        #expect(draft.fromId == "revolut")
        #expect(draft.toId == "compte-courant")
    }

    @Test("PUL-409: swapping Budget → Séparé gives Séparé → Budget: no choice or note, typed description kept")
    func swap_budgetToSeparated_givesSeparatedToBudget() {
        var draft = newDraft()
        draft.selectTo("chantier-dupont")
        draft.customDescription = "Versement travaux"
        #expect(draft.isBudgetToSeparated(accounts: Fixtures.book))
        #expect(draft.countedAsNote(accounts: Fixtures.book, language: .fr) != nil)
        #expect(newDraftDefaultDescription(draft) == "Virement vers Chantier Dupont")

        draft.swapAccounts(accounts: Fixtures.book)

        #expect(draft.fromId == "chantier-dupont")
        #expect(draft.toId == "compte-courant")
        #expect(!draft.isBudgetToSeparated(accounts: Fixtures.book))
        #expect(draft.effectiveCrossSideKind(accounts: Fixtures.book) == .income)
        #expect(draft.countedAsNote(accounts: Fixtures.book, language: .fr) == nil)
        #expect(draft.defaultDescription(accounts: Fixtures.book, language: .fr) == "Virement de Chantier Dupont")
        #expect(draft.resolvedDescription(accounts: Fixtures.book, language: .fr) == "Versement travaux")
    }

    @Test("PUL-409: no swap while a side is empty or when the accounts are locked")
    func swap_sideEmptyOrLocked_isDisabled() {
        let alone = [Fixtures.courant, Fixtures.lyon]
        var empty = newDraft(accounts: alone)
        #expect(empty.toId == nil)
        #expect(!empty.canSwap(accounts: alone))
        empty.swapAccounts(accounts: alone)
        #expect(empty.fromId == "compte-courant")
        #expect(empty.toId == nil)

        let locked = TransferFormDraft(editing: Fixtures.stored(600, from: "compte-courant", to: nil))
        #expect(!locked.canSwap(accounts: Fixtures.book))
    }

    @Test("PUL-409: no swap when the stored « Vers » is archived, since « De » never offers it")
    func swap_storedToArchived_isDisabled() {
        var draft = TransferFormDraft(editing: Fixtures.stored(600, from: "compte-courant", to: "ancien"))
        #expect(draft.toId == "ancien")
        #expect(!draft.canSwap(accounts: Fixtures.book))

        draft.swapAccounts(accounts: Fixtures.book)

        #expect(draft.fromId == "compte-courant")
        #expect(draft.toId == "ancien")
    }

    @Test("PUL-409: the « Compté dans » note follows the Épargne/Dépense choice and is absent otherwise")
    func countedAsNote_savingOrExpenseChoice_followsIt() {
        var draft = newDraft()
        #expect(draft.countedAsNote(accounts: Fixtures.book, language: .fr) == nil)

        draft.selectTo("chantier-dupont")
        #expect(draft.countedAsNote(accounts: Fixtures.book, language: .fr) == "Compté dans ce que tu mets de côté")
        draft.crossSideKind = .expense
        #expect(draft.countedAsNote(accounts: Fixtures.book, language: .fr) == "Compté dans tes dépenses du mois")

        let edit = TransferFormDraft(editing: Fixtures.stored(600, from: "compte-courant", to: "revolut"))
        #expect(edit.countedAsNote(accounts: Fixtures.book, language: .fr) == nil)
    }

    private func newDraftDefaultDescription(_ draft: TransferFormDraft) -> String {
        draft.defaultDescription(accounts: Fixtures.book, language: .fr)
    }
}
