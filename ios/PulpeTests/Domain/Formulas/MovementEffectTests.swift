import Foundation
@testable import Pulpe
import Testing

/// PUL-389 — the twin of `shared/src/calculators/movement-effect.spec.ts`, same data set: we are on
/// 12 November, every account was last entered on 1 November, and the November budget holds a
/// Salaire of 6 000 on Compte courant.
@Suite("MovementEffect")
struct MovementEffectTests {
    private typealias Item = MovementEffect.Item

    private static func date(_ iso: String) -> Date {
        ISO8601DateFormatter().date(from: iso) ?? .distantPast
    }

    private static let entry = date("2026-11-01T08:00:00Z")
    private static let checked = date("2026-11-12T09:00:00Z")
    private static let now = date("2026-11-12T10:00:00Z")

    private static func account(
        _ id: String,
        _ name: String,
        direction: AssetDirection = .own,
        currency: SupportedCurrency = .chf,
        separated: Bool = true,
        archivedAt: Date? = nil,
        latestValue: Decimal = 0,
        latestRecordedAt: Date = MovementEffectTests.entry
    ) -> Asset {
        TestDataFactory.makeAsset(
            id: id, name: name, currency: currency, direction: direction, archivedAt: archivedAt,
            latestValue: latestValue, latestRecordedAt: latestRecordedAt, separatedFromBudget: separated
        )
    }

    private static func compteCourant(_ value: Decimal = 5000) -> Asset {
        account("compte-courant", "Compte courant", separated: false, latestValue: value)
    }

    private static func chantierDupont(
        _ value: Decimal = 20000, archivedAt: Date? = nil, latestRecordedAt: Date = MovementEffectTests.entry
    ) -> Asset {
        account(
            "chantier-dupont", "Chantier Dupont", archivedAt: archivedAt, latestValue: value,
            latestRecordedAt: latestRecordedAt
        )
    }

    private static func pret(_ value: Decimal = 200) -> Asset {
        account("pret", "Prêt", direction: .owe, separated: false, latestValue: value)
    }

    private static let cartePro = account("carte-pro", "Carte pro", direction: .owe)
    private static let chantierLyon = account("chantier-lyon", "Chantier Lyon", currency: .eur, latestValue: 1000)
    private static let accounts = [compteCourant(), chantierDupont(), cartePro, chantierLyon]
    /// 1 CHF = 1.05 EUR
    private static let rates: [SupportedCurrency: Decimal] = [.eur: Decimal(100) / Decimal(105)]
    private static let unmoved = MovementEffect.Available(before: 6000, after: 6000, delta: 0)

    private static func line(
        _ id: String,
        kind: TransactionKind = .expense,
        amount: Decimal,
        accountId: String? = nil,
        assetId: String? = nil,
        checkedAt: Date? = nil
    ) -> BudgetLine {
        var line = TestDataFactory.createBudgetLine(
            id: id, budgetId: "novembre", name: id, amount: amount, kind: kind, recurrence: .oneOff,
            checkedAt: checkedAt
        )
        line.accountId = accountId
        line.assetId = assetId
        return line
    }

    private static func real(
        _ id: String,
        amount: Decimal,
        accountId: String? = nil,
        budgetLineId: String? = nil,
        checkedAt: Date = MovementEffectTests.checked
    ) -> Transaction {
        Transaction(
            id: id, budgetId: "novembre", budgetLineId: budgetLineId, name: id, amount: amount, kind: .expense,
            transactionDate: checked, category: nil, checkedAt: checkedAt, createdAt: checked, updatedAt: checked,
            accountId: accountId
        )
    }

    private static let salaire = line("salaire", kind: .income, amount: 6000, accountId: "compte-courant")

    /// The stored row as a form holds it.
    private func stored(_ line: BudgetLine) -> Item {
        Item(
            type: .budgetLine, id: line.id, kind: line.kind, amount: line.amount, accountId: line.accountId,
            assetId: line.assetId, checkedAt: line.checkedAt
        )
    }

    private func stored(_ real: Transaction) -> Item {
        Item(
            type: .transaction, id: real.id, kind: real.kind, amount: real.amount, accountId: real.accountId,
            budgetLineId: real.budgetLineId, checkedAt: real.checkedAt
        )
    }

    private func expense(
        _ amount: Decimal, _ accountId: String?, checkedAt: Date? = MovementEffectTests.checked
    ) -> Item {
        Item(type: .transaction, kind: .expense, amount: amount, accountId: accountId, checkedAt: checkedAt)
    }

    private func effect(
        lines: [BudgetLine] = [],
        reals: [Transaction] = [],
        accounts: [Asset] = MovementEffectTests.accounts,
        separatedIds: Set<String>? = nil,
        rates: [SupportedCurrency: Decimal] = MovementEffectTests.rates,
        before: Item? = nil,
        after: Item? = nil
    ) -> MovementEffect? {
        MovementEffect.compute(MovementEffect.Input(
            budgetLines: [Self.salaire] + lines,
            transactions: reals,
            rollover: 0,
            separatedIds: separatedIds ?? AccountSides.separatedAccountIds(accounts),
            accounts: accounts,
            rates: rates,
            baseCurrency: .chf,
            before: before,
            after: after,
            now: Self.now
        ))
    }

    private func moves(_ effect: MovementEffect?) -> [String] {
        effect?.accounts.map { "\($0.name): \($0.before) -> \($0.after)" } ?? []
    }

    // MARK: - compute

    @Test
    func ca24_coursesOnCompteCourantLowersTheDisponible_noAccountLine() {
        #expect(effect(after: expense(80, "compte-courant")) == MovementEffect(
            available: .init(before: 6000, after: 5920, delta: -80), accounts: [], onceChecked: false
        ))
    }

    @Test
    func ca24_onChantierDupont_onlyTheAccountMoves() {
        #expect(effect(after: expense(80, "chantier-dupont")) == MovementEffect(
            available: Self.unmoved,
            accounts: [
                .init(
                    accountId: "chantier-dupont", name: "Chantier Dupont", direction: .own, currency: .chf,
                    before: 20000, after: 19920
                ),
            ],
            onceChecked: false
        ))
    }

    @Test
    func ca25_anUncheckedCarreleurAnnouncesTheAccountOnceChecked() {
        let result = effect(
            after: Item(type: .budgetLine, kind: .expense, amount: 3000, accountId: "chantier-dupont", checkedAt: nil)
        )

        #expect(result?.available == Self.unmoved)
        #expect(result?.onceChecked == true)
        #expect(moves(result) == ["Chantier Dupont: 20000 -> 17000"])
    }

    @Test
    func ca27_movingMenuisierToCompteCourantMovesTheDisponibleAndBothAccounts() {
        let menuisier = Self.real("menuisier", amount: 5000, accountId: "chantier-dupont")
        var moved = stored(menuisier)
        moved.accountId = "compte-courant"

        let result = effect(
            reals: [menuisier],
            accounts: [Self.compteCourant(), Self.chantierDupont(15000), Self.cartePro, Self.chantierLyon],
            before: stored(menuisier),
            after: moved
        )

        #expect(result?.available == MovementEffect.Available(before: 6000, after: 1000, delta: -5000))
        #expect(moves(result) == ["Compte courant: 5000 -> 0", "Chantier Dupont: 15000 -> 20000"])
    }

    @Test
    func ca12_aRealOf1000AttachedToCarreleurMovesChantierDupontOnly() {
        let carreleur = Self.line("carreleur", amount: 3000, accountId: "chantier-dupont")
        var attached = expense(1000, nil)
        attached.budgetLineId = "carreleur"

        let result = effect(lines: [carreleur], after: attached)

        #expect(result?.available == Self.unmoved)
        #expect(result?.onceChecked == false)
        #expect(moves(result) == ["Chantier Dupont: 20000 -> 19000"])
    }

    @Test
    func ca15_charpente25000OverdrawsChantierDupont() {
        let result = effect(after: expense(25000, "chantier-dupont"))

        #expect(result?.available == Self.unmoved)
        #expect(result?.accounts.map(\.after) == [-5000])
    }

    @Test
    func ca17_chantierLyonReadsInItsOwnCurrency() {
        let result = effect(after: expense(200, "chantier-lyon"))

        #expect(result?.accounts == [
            MovementEffect.Account(
                accountId: "chantier-lyon", name: "Chantier Lyon", direction: .own, currency: .eur,
                before: 1000, after: 790
            ),
        ])
    }

    @Test
    func ca16_aDebtShowsWhatRemainsDue() {
        let result = effect(after: expense(300, "carte-pro"))

        #expect(result?.accounts == [
            MovementEffect.Account(
                accountId: "carte-pro", name: "Carte pro", direction: .owe, currency: .chf, before: 0, after: 300
            ),
        ])
    }

    @Test
    func ca29_deletingACheckedCarreleurGivesIts3000BackToChantierDupont() {
        let carreleur = Self.line("carreleur", amount: 3000, accountId: "chantier-dupont", checkedAt: Self.checked)

        let result = effect(
            lines: [carreleur],
            accounts: [Self.compteCourant(), Self.chantierDupont(17000)],
            before: stored(carreleur)
        )

        #expect(result?.available == Self.unmoved)
        #expect(moves(result) == ["Chantier Dupont: 17000 -> 20000"])
    }

    @Test
    func ca27_anEditThatChangesNothingOrAnAmountOf0AnnouncesNothing() {
        let menuisier = Self.real("menuisier", amount: 5000, accountId: "chantier-dupont")
        var recheck = stored(menuisier)
        recheck.checkedAt = Self.now

        #expect(effect(reals: [menuisier], before: stored(menuisier), after: recheck) == nil)
        #expect(effect(after: expense(0, "chantier-dupont")) == nil)
    }

    @Test
    func deletingASeparatedPrevisionLeavesItsRealOnTheAccount() {
        let carreleur = Self.line("carreleur", amount: 3000, accountId: "chantier-dupont")
        let carreleurReal = Self.real("carreleur-real", amount: 1000, budgetLineId: "carreleur")

        let result = effect(
            lines: [carreleur],
            reals: [carreleurReal],
            accounts: [Self.compteCourant(), Self.chantierDupont(19000)],
            before: stored(carreleur)
        )

        #expect(result?.available == Self.unmoved)
        #expect(result?.accounts == [])
    }

    @Test
    func flagOff_aSeparatedMovementNeverCountsInTheDisponible() {
        let result = effect(accounts: [], separatedIds: ["chantier-dupont"], after: expense(80, "chantier-dupont"))

        #expect(result == MovementEffect(available: Self.unmoved, accounts: [], onceChecked: false))
    }

    @Test
    func aRepaymentStopsAt0OnTheDebt() {
        let result = effect(
            accounts: [Self.compteCourant(), Self.pret()],
            after: Item(
                type: .budgetLine, kind: .expense, amount: 300, accountId: "compte-courant", assetId: "pret",
                checkedAt: Self.checked
            )
        )

        #expect(result?.available == MovementEffect.Available(before: 6000, after: 5700, delta: -300))
        #expect(moves(result) == ["Compte courant: 5000 -> 4700", "Prêt: 200 -> 0"])
    }

    /// Known limit: the floor already absorbed 100 of the 300, so the saved value will be 200 while
    /// the effect announces 300.
    @Test
    func removingARepaymentTheFloorAbsorbedOverstatesTheDebt() {
        let remboursement = Self.line(
            "remboursement", amount: 300, accountId: "compte-courant", assetId: "pret", checkedAt: Self.checked
        )

        let result = effect(
            lines: [remboursement],
            accounts: [Self.compteCourant(4700), Self.pret(0)],
            before: stored(remboursement)
        )

        #expect(moves(result) == ["Compte courant: 4700 -> 5000", "Prêt: 0 -> 300"])
    }

    @Test
    func aMovementCheckedBeforeTheLastEntryDoesNotMoveTheAccount() {
        let menuisier = Self.real(
            "menuisier", amount: 5000, accountId: "chantier-dupont", checkedAt: Self.date("2026-11-05T09:00:00Z")
        )
        var bigger = stored(menuisier)
        bigger.amount = 6000

        let result = effect(
            reals: [menuisier],
            accounts: [Self.chantierDupont(15000, latestRecordedAt: Self.date("2026-11-10T08:00:00Z"))],
            before: stored(menuisier),
            after: bigger
        )

        #expect(result?.available == Self.unmoved)
        #expect(result?.accounts == [])
    }

    @Test
    func showsNoLineForAnArchivedAccountOrACurrencyWithoutRate() {
        let archived = effect(
            accounts: [Self.chantierDupont(archivedAt: Self.entry)],
            after: expense(80, "chantier-dupont")
        )
        let noRate = effect(rates: [:], after: expense(200, "chantier-lyon"))

        #expect(archived?.accounts == [])
        #expect(noRate?.accounts == [])
    }

    // MARK: - templateLine

    @Test
    func ca28_assuranceChantierLeavesTheStartingDisponibleUnchanged() {
        let salaire = TemplateLine(
            id: "salaire", templateId: "t", name: "Salaire", amount: 6000, kind: .income, recurrence: .fixed,
            description: "", createdAt: Self.entry, updatedAt: Self.entry, accountId: "compte-courant"
        )
        let assurance = MovementEffect.TemplateItem(kind: .expense, amount: 200, accountId: "chantier-dupont")
        var onCompteCourant = assurance
        onCompteCourant.accountId = "compte-courant"

        #expect(MovementEffect.templateLine(
            lines: [salaire], separatedIds: ["chantier-dupont"], before: nil, after: assurance
        ) == Self.unmoved)
        #expect(MovementEffect.templateLine(
            lines: [salaire], separatedIds: ["chantier-dupont"], before: nil, after: onCompteCourant
        ) == MovementEffect.Available(before: 6000, after: 5800, delta: -200))
    }
}
