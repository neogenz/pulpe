import Foundation
@testable import Pulpe
import Testing

/// PUL-392 — the twin of the `an account « d'en face »` cases of
/// `shared/src/calculators/movement-effect.spec.ts`: we are on 12 November, every account was last
/// entered on 1 November, and the November budget holds a Salaire of 6 000 on Compte courant.
@Suite("MovementEffect, account d'en face")
struct MovementEffectCounterpartTests {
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
        separated: Bool = true,
        latestValue: Decimal,
        latestRecordedAt: Date = MovementEffectCounterpartTests.entry
    ) -> Asset {
        TestDataFactory.makeAsset(
            id: id, name: name, direction: direction, latestValue: latestValue,
            latestRecordedAt: latestRecordedAt, separatedFromBudget: separated
        )
    }

    private static func line(
        _ id: String,
        kind: TransactionKind = .expense,
        amount: Decimal,
        accountId: String?,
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

    private static let salaire = line("salaire", kind: .income, amount: 6000, accountId: "compte-courant")

    private func effect(
        lines: [BudgetLine] = [],
        transactions: [Transaction] = [],
        accounts: [Asset],
        before: Item? = nil,
        after: Item? = nil
    ) -> MovementEffect? {
        MovementEffect.compute(MovementEffect.Input(
            budgetLines: [Self.salaire] + lines,
            transactions: transactions,
            rollover: 0,
            separatedIds: AccountSides.separatedAccountIds(accounts),
            accounts: accounts,
            rates: [:],
            baseCurrency: .chf,
            before: before,
            after: after,
            now: Self.now
        ))
    }

    private func moves(_ effect: MovementEffect?) -> [String] {
        effect?.accounts.map { "\($0.name): \($0.before) -> \($0.after)" } ?? []
    }

    // MARK: - an account « d'en face » (PUL-392)

    /// The accounts come in alphabetical order, so the order of the lines comes from the calculation.
    private static func book(
        courant: Decimal = 5000,
        chantier: Decimal = 20000,
        commun: Decimal = 4000,
        communRecordedAt: Date = entry
    ) -> [Asset] {
        [
            account("chantier-dupont", "Chantier Dupont", latestValue: chantier),
            account("compte-commun", "Compte commun", latestValue: commun, latestRecordedAt: communRecordedAt),
            account("compte-courant", "Compte courant", separated: false, latestValue: courant),
            account("credit-auto", "Crédit auto", direction: .owe, separated: false, latestValue: 12000),
            account("livret", "Livret", separated: false, latestValue: 10000),
        ]
    }

    private func prevision(_ kind: TransactionKind, _ amount: Decimal, _ assetId: String) -> Item {
        Item(
            type: .budgetLine, kind: kind, amount: amount, accountId: "compte-courant", assetId: assetId,
            checkedAt: nil
        )
    }

    @Test
    func ca4_aDepenseVerseeSurCompteCommun_lowersTheBudgetAndRaisesTheAccount() {
        let result = effect(accounts: Self.book(), after: prevision(.expense, 1500, "compte-commun"))

        #expect(result?.available == .init(before: 6000, after: 4500, delta: -1500))
        #expect(moves(result) == ["Compte courant: 5000 -> 3500", "Compte commun: 4000 -> 5500"])
    }

    @Test
    func ca4_aLoyerPaidFromTheAccountItWasVerseeOn_leavesTheBudgetAlone() {
        let versee = Self.line(
            "versee", amount: 1500, accountId: "compte-courant", assetId: "compte-commun", checkedAt: Self.checked
        )
        let result = effect(
            lines: [versee],
            accounts: Self.book(commun: 5500, communRecordedAt: Self.date("2026-11-12T09:30:00Z")),
            after: Item(type: .transaction, kind: .expense, amount: 2400, accountId: "compte-commun", checkedAt: nil)
        )

        #expect(result?.available == .init(before: 4500, after: 4500, delta: 0))
        #expect(moves(result) == ["Compte commun: 5500 -> 3100"])
    }

    @Test
    func ca6_anEpargneTowardChantierDupontLeavesTheBudget() {
        let result = effect(accounts: Self.book(), after: prevision(.saving, 2000, "chantier-dupont"))

        #expect(result?.available == .init(before: 6000, after: 4000, delta: -2000))
        #expect(moves(result) == ["Compte courant: 5000 -> 3000", "Chantier Dupont: 20000 -> 22000"])
    }

    @Test
    func ca7_aRevenuDrawnFromChantierDupontReadsTheOriginFirst() {
        let result = effect(accounts: Self.book(), after: prevision(.income, 3000, "chantier-dupont"))

        #expect(result?.available == .init(before: 6000, after: 9000, delta: 3000))
        #expect(moves(result) == ["Chantier Dupont: 20000 -> 17000", "Compte courant: 5000 -> 8000"])
    }

    @Test
    func ca8_aDepenseThatLiftsAnOverdrawnAccountToZero() {
        let result = effect(accounts: Self.book(chantier: -5000), after: prevision(.expense, 5000, "chantier-dupont"))

        #expect(result?.available == .init(before: 6000, after: 1000, delta: -5000))
        #expect(moves(result) == ["Compte courant: 5000 -> 0", "Chantier Dupont: -5000 -> 0"])
    }

    @Test
    func ca11_anEpargne500TowardLivret() {
        let result = effect(accounts: Self.book(), after: prevision(.saving, 500, "livret"))

        #expect(result?.available == .init(before: 6000, after: 5500, delta: -500))
        #expect(moves(result) == ["Compte courant: 5000 -> 4500", "Livret: 10000 -> 10500"])
    }

    @Test
    func ca12_aDepense400RepayingCreditAuto() {
        let result = effect(accounts: Self.book(), after: prevision(.expense, 400, "credit-auto"))

        #expect(result?.available == .init(before: 6000, after: 5600, delta: -400))
        #expect(moves(result) == ["Compte courant: 5000 -> 4600", "Crédit auto: 12000 -> 11600"])
    }

    // MARK: - Free transaction counterpart (PUL-396)

    @Test
    func pul396_freeSaving4500FromCompteCourantToChantierDupont() {
        let result = effect(
            accounts: Self.book(),
            after: Item(
                type: .transaction, kind: .saving, amount: 4500,
                accountId: "compte-courant", assetId: "chantier-dupont", checkedAt: Self.checked
            )
        )

        #expect(result?.available == .init(before: 6000, after: 1500, delta: -4500))
        #expect(result?.onceChecked == false)
        #expect(moves(result) == ["Compte courant: 5000 -> 500", "Chantier Dupont: 20000 -> 24500"])
    }

    @Test
    func pul396_freeIncome2000DrawnFromChantierDupontToCompteCourant() {
        let result = effect(
            accounts: Self.book(),
            after: Item(
                type: .transaction, kind: .income, amount: 2000,
                accountId: "compte-courant", assetId: "chantier-dupont", checkedAt: Self.checked
            )
        )

        #expect(result?.available == .init(before: 6000, after: 8000, delta: 2000))
        #expect(result?.onceChecked == false)
        #expect(moves(result) == ["Chantier Dupont: 20000 -> 18000", "Compte courant: 5000 -> 7000"])
    }

    @Test
    func pul396_freeSaving500WithNilAccountIdAndChantierDupontAssetId() {
        let result = effect(
            accounts: Self.book(),
            after: Item(
                type: .transaction, kind: .saving, amount: 500,
                accountId: nil, assetId: "chantier-dupont", checkedAt: Self.checked
            )
        )

        #expect(result?.available == .init(before: 6000, after: 5500, delta: -500))
        #expect(moves(result) == ["Chantier Dupont: 20000 -> 20500"])
    }

    @Test
    func pul396_deletingPrevisionCarryingAccountIdAndAssetIdLeavesCheckedRealOnBothAccounts() {
        let epargne = Self.line(
            "epargne", kind: .saving, amount: 2000,
            accountId: "compte-courant", assetId: "chantier-dupont", checkedAt: nil
        )
        let epargneReal = Transaction(
            id: "epargne-real", budgetId: "novembre", budgetLineId: "epargne", name: "epargne-real",
            amount: 1000, kind: .saving, transactionDate: Self.checked, category: nil,
            checkedAt: Self.checked, createdAt: Self.checked, updatedAt: Self.checked
        )

        let result = effect(
            lines: [epargne],
            transactions: [epargneReal],
            accounts: Self.book(courant: 4000, chantier: 21000),
            before: Item(
                type: .budgetLine, id: "epargne", kind: .saving, amount: 2000,
                accountId: "compte-courant", assetId: "chantier-dupont", checkedAt: nil
            )
        )

        #expect(result?.available == .init(before: 4000, after: 5000, delta: 1000))
        #expect(moves(result) == [])
    }

    /// The server leaves the freed withdrawal on Compte courant only: the 500 is no longer drawn
    /// from Chantier Dupont.
    @Test
    func pul396_deletingPlannedGoalWithdrawalFreesItsRealWithoutTheCounterpart() {
        let retrait = Self.line(
            "retrait", kind: .income, amount: 500,
            accountId: "compte-courant", assetId: "chantier-dupont"
        )
        var retraitReal = Transaction(
            id: "retrait-real", budgetId: "novembre", budgetLineId: "retrait", name: "retrait-real",
            amount: 500, kind: .income, transactionDate: Self.checked, category: nil,
            checkedAt: Self.checked, createdAt: Self.checked, updatedAt: Self.checked
        )
        retraitReal.sourceSavingsGoalId = "goal-voyage"

        let result = effect(
            lines: [retrait],
            transactions: [retraitReal],
            accounts: Self.book(courant: 4000, chantier: 21000),
            before: Item(
                type: .budgetLine, id: "retrait", kind: .income, amount: 500,
                accountId: "compte-courant", assetId: "chantier-dupont", checkedAt: nil
            )
        )

        #expect(moves(result) == ["Chantier Dupont: 21000 -> 21500"])
    }
}
