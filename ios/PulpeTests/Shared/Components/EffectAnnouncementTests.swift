import Foundation
@testable import Pulpe
import Testing

/// PUL-389 CA24 to CA29: the words and figures of the effect block and of every announcement that
/// repeats it. The numbers come from the shared effect; these tests pin what the user reads.
/// Data set of the ticket: Compte courant 5 000 (budget), Chantier Dupont 20 000 (separated),
/// Carte pro (debt, separated) at 0, Chantier Lyon 1 000 EUR (separated), Salaire 6 000.
@MainActor
struct EffectAnnouncementTests {
    private static let rates: [SupportedCurrency: Decimal] = [.eur: Decimal(100) / Decimal(105)]

    private static func assets(chantier: Decimal = 20000) -> [Asset] {
        [
            TestDataFactory.makeAsset(id: "courant", name: "Compte courant", latestValue: 5000),
            TestDataFactory.makeAsset(
                id: "chantier", name: "Chantier Dupont", latestValue: chantier, separatedFromBudget: true
            ),
            TestDataFactory.makeAsset(
                id: "carte", name: "Carte pro", direction: .owe, latestValue: 0, separatedFromBudget: true
            ),
            TestDataFactory.makeAsset(
                id: "lyon", name: "Chantier Lyon", currency: .eur, latestValue: 1000, separatedFromBudget: true
            ),
        ]
    }

    private static func store(chantier: Decimal = 20000) async -> AssetStore {
        let service = MockAssetService()
        service.stubbedNetWorth = NetWorth(
            totals: NetWorthTotals(baseCurrency: .chf, gross: 25000, debts: 0, net: 25000, incomplete: false),
            categories: [AssetCategory(id: "c1", name: "Comptes", total: 25000)],
            assets: assets(chantier: chantier),
            rates: rates
        )
        let store = AssetStore(service: service)
        await store.forceRefresh()
        return store
    }

    private static func ledger(
        lines: [BudgetLine] = [], sectionLines: [BudgetLine] = []
    ) async -> MonthLedger {
        var base = MonthLedger(
            lines: [TestDataFactory.createBudgetLine(id: "salaire", amount: 6000, kind: .income)] + lines,
            transactions: [], rollover: 0
        )
        base.sides.lines = sectionLines
        return await store().informing(base, flagEnabled: true)
    }

    private func amount(_ value: Decimal) -> String { value.asAmount(for: .chf) }

    // MARK: - CA24, CA25

    @Test("CA24: Courses 80 on Compte courant lowers the disponible, no account line")
    func ca24_budgetAccount() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 80, lineId: nil, accountId: "courant", isChecked: true
            )
        ))
        #expect(impact.title(currency: .chf) == "Ton disponible baisse de \(amount(80))")
        #expect(impact.before == 6000 && impact.after == 5920)
        #expect(impact.accounts.isEmpty)
    }

    @Test("CA24: the same 80 on Chantier Dupont: the disponible does not move, the account does")
    func ca24_separatedAccount() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 80, lineId: nil, accountId: "chantier", isChecked: true
            )
        ))
        #expect(impact.title(currency: .chf) == "Ton disponible ne bouge pas")
        let account = try #require(impact.accounts.first)
        #expect(ImpactBlock.AccountLine(account).label == "Chantier Dupont :")
        #expect(account.before == 20000 && account.after == 19920)
        #expect(impact.pendingTitle == nil)
        #expect(impact.announcement(currency: .chf)
            == "ton disponible ne bouge pas · Chantier Dupont : \(amount(20000)) → \(amount(19920))")
    }

    @Test("CA25: unchecked, the account lines sit under « Une fois pointée : »")
    func ca25_uncheckedCarreleur() async throws {
        let impact = try #require(MovementImpact.forecast(
            ledger: await Self.ledger(), kind: .expense, amount: 3000, accountId: "chantier"
        ))
        #expect(impact.title(currency: .chf) == "Ton disponible ne bouge pas")
        #expect(impact.pendingTitle == "Une fois pointée :")
        let account = try #require(impact.accounts.first)
        #expect(account.before == 20000 && account.after == 17000)
    }

    @Test("CA25: a Revenu reads « Une fois pointé : »")
    func ca25_uncheckedIncome() async throws {
        let impact = try #require(MovementImpact.forecast(
            ledger: await Self.ledger(), kind: .income, amount: 10000, accountId: "chantier"
        ))
        #expect(impact.pendingTitle == "Une fois pointé :")
    }

    // MARK: - CA26

    @Test("CA26: below zero the figure takes the ocre ink and the minus sign, and saving stays allowed")
    func ca26_overdrawn() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 25000, lineId: nil, accountId: "chantier", isChecked: true
            )
        ))
        let line = ImpactBlock.AccountLine(try #require(impact.accounts.first))
        #expect(line.after == -5000)
        #expect(ImpactBlock.AccountLine.isOverdrawn(line.after))
        #expect(!ImpactBlock.AccountLine.isOverdrawn(line.before))
        #expect(line.text(line.after, blockCurrency: .chf).contains("5"))
        #expect(line.text(line.after, blockCurrency: .chf).first.map { "-−".contains($0) } == true)
    }

    @Test("CA26: an account in another currency reads in its own")
    func ca26_otherCurrency() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 200, lineId: nil, accountId: "lyon", isChecked: true
            )
        ))
        let line = ImpactBlock.AccountLine(try #require(impact.accounts.first))
        #expect(line.label == "Chantier Lyon :")
        #expect(line.text(line.before, blockCurrency: .chf) == Decimal(1000).asCurrency(.eur))
        #expect(line.text(line.after, blockCurrency: .chf) == Decimal(790).asCurrency(.eur))
    }

    @Test("CA26: a debt says what is left to pay")
    func ca26_debt() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 300, lineId: nil, accountId: "carte", isChecked: true
            )
        ))
        let account = try #require(impact.accounts.first)
        #expect(ImpactBlock.AccountLine(account).label == "Reste dû sur Carte pro :")
        #expect(account.before == 0 && account.after == 300)
        #expect(impact.announcement(currency: .chf).contains("Reste dû sur Carte pro : \(amount(0)) → \(amount(300))"))
    }

    // MARK: - CA27

    private static func menuisier() -> BudgetLine {
        TestDataFactory.createBudgetLine(
            id: "menuisier", name: "Menuisier", amount: 5000, isChecked: true, accountId: "chantier"
        )
    }

    @Test("CA27: an edit that moves an account keeps the verdict as its title, not the month")
    func ca27_editMovingAnAccountKeepsTheVerdict() async {
        let line = Self.menuisier()
        let impact = BudgetLineEditImpact.compute(
            ledger: await Self.ledger(sectionLines: [line]), line: line, amount: 5000, kind: .expense,
            place: (accountId: "courant", assetId: nil)
        )
        #expect(impact.forecastTitle(month: 11, currency: .chf) == "Ton disponible baisse de \(amount(5000))")
        #expect(impact.figures.before == 6000 && impact.figures.after == 1000)
        #expect(impact.figures.accounts.map(\.name) == ["Compte courant", "Chantier Dupont"])
    }

    @Test("CA27: the block appears only when the amount, the nature, the account or the link moves")
    func ca27_onlyOnAChange() {
        let line = Self.menuisier()
        let same = (accountId: line.accountId, assetId: line.assetId)
        #expect(!BudgetLineEditImpact.isChange(of: line, amount: 5000, kind: .expense, place: same))
        #expect(BudgetLineEditImpact.isChange(of: line, amount: 4000, kind: .expense, place: same))
        #expect(BudgetLineEditImpact.isChange(of: line, amount: 5000, kind: .saving, place: same))
        #expect(BudgetLineEditImpact.isChange(of: line, amount: 5000, kind: .expense, place: (nil, nil)))
        #expect(BudgetLineEditImpact.isChange(
            of: line, amount: 5000, kind: .expense, place: (line.accountId, "pret")
        ))
    }

    // MARK: - CA28

    @Test("CA28: screen readers read the block as one label")
    func ca28_oneLabel() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 80, lineId: nil, accountId: "chantier", isChecked: true
            )
        ))
        let block = ImpactBlock(title: impact.title(currency: .chf), impact: impact, currency: .chf)
        let before = Decimal(20000).asAmount(for: .chf)
        let after = Decimal(19920).asAmount(for: .chf)
        #expect(block.accessibilitySummary(amountsHidden: false)
            == "Ton disponible ne bouge pas. Chantier Dupont, avant \(before), après \(after).")
    }

    @Test("CA28: hidden amounts hide every figure, the title's included, and keep the names")
    func ca28_hiddenAmounts() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 80, lineId: nil, accountId: "courant", isChecked: true
            )
        ))
        let block = ImpactBlock(title: impact.title(currency: .chf), impact: impact, currency: .chf)
        #expect(block.titleParts?.figure == amount(80))
        #expect(block.titleParts?.lead == "Ton disponible baisse de ")
        let hidden = block.accessibilitySummary(amountsHidden: true)
        #expect(!hidden.contains("80"))
        #expect(!hidden.contains("5920"))
        #expect(hidden.hasPrefix("Ton disponible baisse de"))

        let separated = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 80, lineId: nil, accountId: "chantier", isChecked: true
            )
        ))
        let named = ImpactBlock(title: separated.title(currency: .chf), impact: separated, currency: .chf)
        #expect(named.accessibilitySummary(amountsHidden: true) == "Ton disponible ne bouge pas. Chantier Dupont.")
        #expect(named.titleParts == nil)
    }

    // MARK: - CA29

    @Test("CA29: « Aucune prévision » reads the verdict then the account lines")
    func ca29_unplannedAnnouncement() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 80, lineId: nil, accountId: "chantier", isChecked: true
            )
        ))
        #expect(impact.announcement(currency: .chf).hasPrefix("ton disponible ne bouge pas · Chantier Dupont :"))
    }

    @Test("CA29: unchecked, « Une fois pointée : » heads the first account line without a stray separator")
    func ca29_pendingTitleJoinsFirstLine() async throws {
        let impact = try #require(MovementImpact.forecast(
            ledger: await Self.ledger(), kind: .expense, amount: 3000, accountId: "chantier"
        ))
        #expect(impact.announcement(currency: .chf)
            == "ton disponible ne bouge pas · Une fois pointée : Chantier Dupont : \(amount(20000)) → \(amount(17000))")
    }

    @Test("CA29: hidden amounts keep the account names and drop every figure")
    func ca29_announcementHidesAmounts() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 80, lineId: nil, accountId: "chantier", isChecked: true
            )
        ))
        let text = impact.announcement(currency: .chf, hidesAmounts: true)
        #expect(text == "ton disponible ne bouge pas · Chantier Dupont")
        #expect(!text.contains("19"))
    }

    @Test("CA29: hidden amounts replace the verdict's figure")
    func ca29_hiddenVerdict() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .expense, amount: 80, lineId: nil, accountId: "courant", isChecked: true
            )
        ))
        #expect(impact.announcement(currency: .chf, hidesAmounts: true) == "ton disponible baisse de Montant masqué")
    }

    @Test("CA29: deleting a checked Carreleur gives its 3 000 back to Chantier Dupont")
    func ca29_deleteCarreleur() async throws {
        let carreleur = TestDataFactory.createBudgetLine(
            id: "carreleur", name: "Carreleur", amount: 3000, isChecked: true, accountId: "chantier"
        )
        let coord = BudgetDetailsCoordinator(budgetId: "test-budget-1", budgetLineService: MockBudgetLineService())
        await coord.dispatch(.addBudgetLine(carreleur))
        coord.dataStore.registerSeparatedAccounts(Self.assets(chantier: 17000))
        let store = await Self.store(chantier: 17000)

        let impact = coord.dataStore.impactOfRemoving(lineId: "carreleur") {
            store.informing($0, flagEnabled: true)
        }

        #expect(impact.title(currency: .chf) == "Ton disponible ne bouge pas")
        let account = try #require(impact.accounts.first)
        #expect(account.name == "Chantier Dupont")
        #expect(account.before == 17000 && account.after == 20000)
        #expect(impact.announcement(currency: .chf)
            == "ton disponible ne bouge pas · Chantier Dupont : \(amount(17000)) → \(amount(20000))")
    }

    @Test("CA29: flag off, deleting announces the disponible alone")
    func ca29_deleteFlagOff() async {
        let carreleur = TestDataFactory.createBudgetLine(id: "carreleur", amount: 3000, accountId: "chantier")
        let coord = BudgetDetailsCoordinator(budgetId: "test-budget-1", budgetLineService: MockBudgetLineService())
        await coord.dispatch(.addBudgetLine(carreleur))
        coord.dataStore.registerSeparatedAccounts(Self.assets())
        let store = await Self.store()

        let impact = coord.dataStore.impactOfRemoving(lineId: "carreleur") {
            store.informing($0, flagEnabled: false)
        }

        #expect(impact.accounts.isEmpty)
        #expect(impact.delta == 0)
    }

    @Test("CA29: spreading a Dépense of Chantier Dupont announces its account and spares the disponible")
    func ca29_spread() async throws {
        let bois = TestDataFactory.createBudgetLine(
            id: "bois", name: "Bois", amount: 1200, recurrence: .oneOff, accountId: "chantier"
        )
        let source = SpreadExistingSource(
            id: "bois", sourceType: .budgetLine, kind: .expense, name: "Bois", total: 1200, month: 11, year: 2026
        )

        let impact = source.impact(share: 100, on: await Self.ledger(sectionLines: [bois]))

        #expect(impact.delta == 0)
        let account = try #require(impact.accounts.first)
        #expect(account.name == "Chantier Dupont")
        #expect(account.before == 20000 && account.after == 19900)
    }

    // MARK: - PUL-396: assetId on free movements, hors-budget note & eyebrow

    @Test("PUL-396: free saving with counterpart moves both Compte courant and Chantier Dupont")
    func freeSavingWithCounterpart() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .saving, amount: 4500, lineId: nil, accountId: "courant", assetId: "chantier", isChecked: true
            )
        ))
        #expect(impact.title(currency: .chf) == "Ton disponible baisse de \(amount(4500))")
        #expect(impact.accounts.map(\.name) == ["Compte courant", "Chantier Dupont"])
        #expect(impact.accounts.first?.after == 500)
        #expect(impact.accounts.last?.after == 24500)
    }

    @Test("PUL-396: separatedNote is spoken by VoiceOver even when amounts are hidden, and eyebrow leads the summary")
    func separatedNoteAndEyebrowAccessibility() async throws {
        let impact = try #require(MovementImpact.compute(
            ledger: await Self.ledger(), draft: .init(
                kind: .income, amount: 4500, lineId: nil, accountId: "chantier", isChecked: true
            )
        ))
        let note = MovementImpact.separatedAccountNote(accountName: "Chantier Dupont", kind: .income, language: .fr)
        let block = ImpactBlock(
            title: impact.title(currency: .chf),
            impact: impact,
            currency: .chf,
            eyebrow: "Budget · novembre 2026",
            separatedNote: note
        )
        let summaryHidden = block.accessibilitySummary(amountsHidden: true)
        #expect(summaryHidden.hasPrefix("Budget · novembre 2026"))
        #expect(summaryHidden.contains("Chantier Dupont est séparé de ton budget"))
        #expect(summaryHidden.contains("Versée sur"))
    }
}
