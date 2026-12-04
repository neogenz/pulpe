import Foundation
@testable import Pulpe
import Testing

@MainActor
struct AssetFormDraftTests {
    private let categories = [
        AssetCategory(id: "c1", name: "Comptes", total: 0),
        AssetCategory(id: "c2", name: "Épargne", total: 0),
        AssetCategory(id: "c3", name: "Leasing", total: 0),
    ]

    private func valid() -> AssetFormDraft {
        var draft = AssetFormDraft()
        draft.name = "Compte UBS"
        draft.category = .existing(id: "c1")
        draft.amount = 12000
        return draft
    }

    @Test("CA1: a new element counts in the budget; off, the form says what it means")
    func ca1_countsInBudgetOnNewAndHintOff() {
        var draft = valid()
        #expect(draft.countsInBudget)
        #expect(!draft.createPayload(categoryId: "c1").separatedFromBudget)

        draft.countsInBudget = false
        #expect(draft.createPayload(categoryId: "c1").separatedFromBudget)
        #expect(AssetFormDraft.separatedHint.hasPrefix("Les mouvements de ce compte restent visibles dans ton budget"))
        #expect(AssetFormDraft.separatedHint.hasSuffix("Seule la valeur de ce compte bouge."))
    }

    @Test("CA1: editing reads the setting back, and only a change sends it")
    func ca1_editSendsOnlyAChange() {
        let separated = TestDataFactory.makeAsset(separatedFromBudget: true)
        var draft = AssetFormDraft(asset: separated)
        #expect(!draft.countsInBudget)
        #expect(draft.submission(original: separated) == .close)

        draft.countsInBudget = true
        var updates = AssetUpdate()
        updates.separatedFromBudget = false
        #expect(draft.submission(original: separated) == .edit(AssetEdit(updates: updates)))
    }

    @Test("CA6: separating the default account warns before saving, once only")
    func ca6_defaultAccountWarning() {
        let revolut = TestDataFactory.makeAsset(id: "revolut", name: "Revolut")
        var draft = AssetFormDraft(asset: revolut)
        #expect(draft.defaultAccountWarning(original: revolut, defaultId: "revolut") == nil)

        draft.countsInBudget = false
        let warning = draft.defaultAccountWarning(original: revolut, defaultId: "revolut")
        #expect(warning == "Revolut ne sera plus ton compte par défaut")
        #expect(draft.defaultAccountWarning(original: revolut, defaultId: "autre") == nil)
        #expect(draft.defaultAccountWarning(original: nil, defaultId: "revolut") == nil)
    }

    @Test func nameTypeAndValueAreRequired() {
        var draft = valid()
        draft.name = "  "
        #expect(!draft.isValid)
        #expect(draft.nameError != nil)

        draft = valid()
        draft.category = nil
        #expect(!draft.isValid)

        draft = valid()
        draft.amount = nil
        #expect(!draft.isValid)

        #expect(valid().isValid)
        #expect(AssetFormDraft().nameError == nil)
    }

    @Test func editing_prefillsTheLastValue_andTheOverdraft() {
        let account = AssetFormDraft(asset: TestDataFactory.makeAsset(latestValue: 1200))
        #expect(account.amount == 1200)
        #expect(!account.isOverdraft)

        let overdrawn = AssetFormDraft(asset: TestDataFactory.makeAsset(latestValue: -300))
        #expect(overdrawn.amount == 300)
        #expect(overdrawn.isOverdraft)
        #expect(overdrawn.signedValue == -300)

        let debt = AssetFormDraft(asset: TestDataFactory.makeAsset(direction: .owe, latestValue: 8000))
        #expect(!debt.isOverdraft)
        #expect(debt.signedValue == 8000)
    }

    // MARK: - Types

    @Test func typesFollowTheDirection_mostUsedFirst() {
        let assets = [
            TestDataFactory.makeAsset(id: "a1", categoryId: "c2"),
            TestDataFactory.makeAsset(id: "a2", categoryId: "c1"),
            TestDataFactory.makeAsset(id: "a3", categoryId: "c2"),
            TestDataFactory.makeAsset(id: "d1", categoryId: "c3", direction: .owe),
        ]

        let own = AssetFormDraft.typeOptions(
            direction: .own, categories: categories, assets: assets, starters: ["Comptes", "Épargne", "Biens"]
        )
        #expect(own.used.map(\.id) == ["c2", "c1"])
        #expect(own.suggestions == ["Biens"])
        #expect(own.defaultChoice == .existing(id: "c2"))
    }

    @Test func aDebtNeverOffersTheTypesOfWhatIHave() {
        let assets = [TestDataFactory.makeAsset(categoryId: "c1")]

        let owe = AssetFormDraft.typeOptions(
            direction: .owe, categories: categories, assets: assets, starters: ["Crédit", "leasing"]
        )
        #expect(owe.used.isEmpty)
        #expect(owe.suggestions == ["Crédit", "leasing"])
        #expect(owe.defaultChoice == .starter(name: "Crédit"))
    }

    @Test func typedNameMatchingAType_resolvesToIt() {
        #expect(AssetFormDraft.choice(forName: " comptes ", existing: categories) == .existing(id: "c1"))
        #expect(AssetFormDraft.choice(forName: "Crypto", existing: categories) == .starter(name: "Crypto"))
        #expect(AssetFormDraft.choice(forName: "  ", existing: categories) == nil)
    }

    // MARK: - Payloads

    @Test func createPayload_signsAnOverdraft_neverADebt() {
        var draft = valid()
        draft.amount = 300
        draft.isOverdraft = true
        #expect(draft.createPayload(categoryId: "c1").value == -300)
        #expect(!draft.createPayload(categoryId: "c1").inPulpe)

        draft.direction = .owe
        #expect(draft.createPayload(categoryId: "c1").value == 300)
    }

    @Test func untouchedEdit_closes_andCreationCreates() {
        let original = TestDataFactory.makeAsset(categoryId: "c1", name: "Compte UBS")

        #expect(AssetFormDraft(asset: original).submission(original: original) == .close)
        #expect(valid().submission(original: nil) == .create)
    }

    @Test func editAfterACheck_prefillsTheUpToDateValue_andSendsNoSnapshotWhenUntouched() {
        let livret = TestDataFactory.makeAsset(name: "Livret", latestValue: 10500, recordedValue: 10000)
        let draft = AssetFormDraft(asset: livret)

        #expect(draft.amount == 10500)
        #expect(draft.submission(original: livret) == .close)
    }

    @Test func edit_sendsOnlyWhatChanged() {
        let original = TestDataFactory.makeAsset(categoryId: "c1", name: "Compte UBS", latestValue: 1000)

        var value = AssetFormDraft(asset: original)
        value.amount = 1500
        #expect(value.submission(original: original) == .edit(AssetEdit(value: 1500)))

        var name = AssetFormDraft(asset: original)
        name.name = " UBS "
        #expect(name.submission(original: original) == .edit(AssetEdit(updates: AssetUpdate(name: "UBS"))))

        var type = AssetFormDraft(asset: original)
        type.category = .starter(name: "Crypto")
        #expect(type.submission(original: original) == .edit(AssetEdit(category: .starter(name: "Crypto"))))

        var overdraft = AssetFormDraft(asset: original)
        overdraft.isOverdraft = true
        #expect(overdraft.submission(original: original) == .edit(AssetEdit(value: -1000)))
    }

    // MARK: - PUL-393: « Cet argent est sur un de tes comptes ? »

    private func separated(_ amount: Decimal = 3000) -> AssetFormDraft {
        var draft = AssetFormDraft(currency: .chf)
        draft.name = "Chantier Martin"
        draft.category = .existing(id: "c1")
        draft.amount = amount
        draft.countsInBudget = false
        return draft
    }

    private let book = TransferFixtures.book

    @Test("CA11: a separated own account with a value is asked, and the sentence says 5 000 → 2 000")
    func ca11_questionAndSentence() throws {
        var draft = separated()
        #expect(draft.offersCreationSource(accounts: book))
        #expect(draft.creationSourceChoices(accounts: book).own.map(\.id) == ["compte-courant", "revolut"])

        draft.fundedFromAssetId = "compte-courant"
        let sentence = try #require(draft.creationSourceSentence(
            accounts: book, rates: TransferFixtures.rates, baseCurrency: .chf, now: TransferFixtures.now, language: .fr
        ))
        let (before, after) = (Decimal(5000).asAmount(for: .chf), Decimal(2000).asAmount(for: .chf))
        #expect(sentence == "Compte courant passera de \(before) à \(after)")
        #expect(!sentence.contains("CHF"))
        #expect(draft.createPayload(categoryId: "c1", accounts: book).fundedFromAssetId == "compte-courant")
    }

    @Test("CA13: no question for a debt, a value of 0 or less, an account in the budget or another currency")
    func ca13_questionAbsent() {
        var debt = separated()
        debt.direction = .owe
        var zero = separated(0)
        zero.fundedFromAssetId = "compte-courant"
        var overdraft = separated(50)
        overdraft.isOverdraft = true
        var inBudget = separated()
        inBudget.countsInBudget = true
        var euro = separated()
        euro.currency = .eur

        #expect(!debt.offersCreationSource(accounts: book))
        #expect(!zero.offersCreationSource(accounts: book))
        #expect(!overdraft.offersCreationSource(accounts: book))
        #expect(!inBudget.offersCreationSource(accounts: book))
        #expect(euro.creationSourceChoices(accounts: book).own.isEmpty)
        #expect(!separated().offersCreationSource(accounts: [TransferFixtures.dupont]))
    }

    @Test("CA13: a choice the list no longer offers is not sent")
    func ca13_staleChoiceIsDropped() {
        var draft = separated()
        draft.fundedFromAssetId = "compte-courant"
        #expect(draft.createPayload(categoryId: "c1", accounts: book).fundedFromAssetId == "compte-courant")

        draft.amount = 0
        #expect(draft.createPayload(categoryId: "c1", accounts: book).fundedFromAssetId == nil)
        draft.amount = 3000
        draft.countsInBudget = true
        #expect(draft.createPayload(categoryId: "c1", accounts: book).fundedFromAssetId == nil)
        draft.countsInBudget = false
        draft.currency = .eur
        #expect(draft.createPayload(categoryId: "c1", accounts: book).fundedFromAssetId == nil)
    }

    @Test("CA12, CA13: without a choice, nothing is sent, and an edit never asks")
    func ca12_noChoiceNothingSent() {
        let draft = separated()
        #expect(draft.createPayload(categoryId: "c1", accounts: book).fundedFromAssetId == nil)

        let existing = TransferFixtures.martin
        #expect(!AssetFormDraft(asset: existing).showsCreationSource(isEditing: true, accounts: book))
        #expect(draft.showsCreationSource(isEditing: false, accounts: book))
    }

    // MARK: - Holding account (PUL-388)

    private static let pro = TestDataFactory.makeAsset(id: "pro", name: "Compte pro", latestValue: 5000)
    private static let revolut = TestDataFactory.makeAsset(id: "revolut", name: "Revolut", latestValue: 200)
    private static let chantier = TestDataFactory.makeAsset(
        id: "chantier", name: "Chantier Dupont", latestValue: 20000, separatedFromBudget: true,
        holdingAccountId: "pro"
    )
    private static let accounts = [pro, revolut, chantier]

    @Test("the link is sent alone, only when it moved, never once the account counts in the budget again")
    func holdingAccount_sendsOnlyAChange() {
        let unlinked = TestDataFactory.makeAsset(id: "chantier", separatedFromBudget: true)
        var draft = AssetFormDraft(asset: unlinked)
        #expect(draft.submission(original: unlinked) == .close)

        draft.holdingAccountId = "pro"
        var link = AssetUpdate()
        link.holdingAccountId = .some("pro")
        #expect(draft.submission(original: unlinked) == .edit(AssetEdit(updates: link)))

        var cleared = AssetFormDraft(asset: Self.chantier)
        cleared.holdingAccountId = nil
        var none = AssetUpdate()
        none.holdingAccountId = .some(nil)
        #expect(cleared.submission(original: Self.chantier) == .edit(AssetEdit(updates: none)))

        var back = AssetFormDraft(asset: Self.chantier)
        back.holdingAccountId = "revolut"
        back.countsInBudget = true
        var reset = AssetUpdate()
        reset.separatedFromBudget = false
        #expect(back.submission(original: Self.chantier) == .edit(AssetEdit(updates: reset)))
    }

    @Test("a currency round trip keeps the holding account, shown and sent only while the currency offers it")
    func holdingAccount_keptAcrossACurrencyRoundTrip() {
        let accounts = [
            TestDataFactory.makeAsset(id: "eur-pro", currency: .eur, inPulpe: true),
            TestDataFactory.makeAsset(id: "chf-pro", inPulpe: true),
        ]
        var draft = valid()
        draft.countsInBudget = false
        draft.holdingAccountId = "chf-pro"

        draft.currency = .eur
        #expect(draft.offeredHoldingAccountId(accounts: accounts) == nil)
        #expect(draft.createPayload(categoryId: "c1", accounts: accounts).holdingAccountId == nil)

        draft.currency = .chf
        #expect(draft.offeredHoldingAccountId(accounts: accounts) == "chf-pro")
        #expect(draft.createPayload(categoryId: "c1", accounts: accounts).holdingAccountId == "chf-pro")
    }

    @Test("the field offers the budget's own accounts, never an account of the budget, a debt or no flag")
    func holdingAccount_shownOnlyOnASeparatedOwnAccount() {
        let draft = AssetFormDraft(asset: Self.chantier)
        #expect(draft.showsHoldingAccount(flagEnabled: true, accounts: Self.accounts))
        #expect(AccountSides.accountChoices(Self.accounts, request: draft.holdingAccountRequest).own.map(\.id)
            == ["pro", "revolut"])
        #expect(!draft.showsHoldingAccount(flagEnabled: false, accounts: Self.accounts))
        #expect(!AssetFormDraft(asset: Self.pro).showsHoldingAccount(flagEnabled: true, accounts: Self.accounts))
        let debt = TestDataFactory.makeAsset(id: "dette", direction: .owe, separatedFromBudget: true)
        #expect(!AssetFormDraft(asset: debt).showsHoldingAccount(flagEnabled: true, accounts: Self.accounts))
    }

    @Test("an account that holds Chantier Dupont opens on what the bank shows, split in two lines")
    func holder_opensOnTheBankBalance() throws {
        var draft = AssetFormDraft(asset: Self.pro, assets: Self.accounts)
        #expect(draft.amount == 25000)
        #expect(draft.holdsSeparatedMoney)
        let breakdown = try #require(draft.bankBreakdown)
        #expect(breakdown.deductions.map(\.name) == ["Chantier Dupont"])
        #expect(breakdown.deductions.map(\.value) == [20000])
        #expect(breakdown.forBudget == 5000)
        #expect(draft.submission(original: Self.pro) == .close)

        draft.amount = 26000
        #expect(draft.bankBreakdown?.forBudget == 6000)
        #expect(draft.submission(original: Self.pro) == .edit(AssetEdit(value: 6000)))

        draft.amount = 15000
        #expect(draft.submission(original: Self.pro) == .edit(AssetEdit(value: -5000)))
    }

    @Test("without a held account the form is today's; set aside in the same edit, the typed value is saved whole")
    func holder_withoutHeldMoney_isUnchanged() {
        let plain = AssetFormDraft(asset: Self.revolut, assets: Self.accounts)
        #expect(plain.amount == 200)
        #expect(plain.bankBreakdown == nil)

        var released = AssetFormDraft(asset: Self.pro, assets: Self.accounts)
        released.countsInBudget = false
        var separate = AssetUpdate()
        separate.separatedFromBudget = true
        #expect(released.bankBreakdown == nil)
        // The prefill is the bank's figure, which counts Chantier Dupont: saved as it stands, it would count twice.
        #expect(released.submission(original: Self.pro) == .edit(AssetEdit(updates: separate)))
        released.amount = 24000
        #expect(released.submission(original: Self.pro) == .edit(AssetEdit(updates: separate, value: 24000)))

        let archived = TestDataFactory.makeAsset(
            id: "chantier", archivedAt: .distantPast, latestValue: 20000, separatedFromBudget: true,
            holdingAccountId: "pro"
        )
        #expect(AssetFormDraft(asset: Self.pro, assets: [Self.pro, archived]).held.isEmpty)
    }
}
