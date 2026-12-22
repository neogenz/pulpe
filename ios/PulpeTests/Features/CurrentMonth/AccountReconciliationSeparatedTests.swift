import Foundation
@testable import Pulpe
import Testing

/// PUL-391 — the twin of the `bankBreakdown` and separated `rankedPointingCandidates` cases of
/// `shared/src/calculators/account-reconciliation.spec.ts`, same data set: Compte pro holds the 5 000
/// checked this month; Chantier Dupont (20 000) and Compte commun (3 000) are separated, last entered
/// on 1 November; we compare on 12 November.
@Suite("AccountReconciliation, separated accounts")
struct AccountReconciliationSeparatedTests {
    private static func date(_ iso: String) -> Date {
        ISO8601DateFormatter().date(from: iso) ?? .distantPast
    }

    private static let entry = date("2026-11-01T08:00:00Z")
    private static let checked = date("2026-11-05T09:00:00Z")
    private static let now = date("2026-11-12T10:00:00Z")

    private static func separatedAccount(_ id: String, _ name: String, _ value: Decimal) -> Asset {
        TestDataFactory.makeAsset(
            id: id, name: name, latestValue: value, latestRecordedAt: entry, separatedFromBudget: true
        )
    }

    private static let chantier = separatedAccount("chantier-dupont", "Chantier Dupont", 20_000)
    private static let commun = separatedAccount("compte-commun", "Compte commun", 3_000)

    private func breakdown(_ totalCents: Int, _ chosen: [Asset]) -> AccountReconciliation.BankBreakdown {
        AccountReconciliation.bankBreakdown(totalCents: totalCents, realizedBalance: 5_000, chosen: chosen)
    }

    // MARK: - bankBreakdown

    @Test("CA3: 25 000 at the bank with Chantier Dupont chosen leaves 5 000 for the budget, no gap")
    func bankBreakdown_ca3_leavesNoGap() {
        #expect(breakdown(2_500_000, [Self.chantier]) == .init(
            bank: 25_000,
            deductions: [.init(accountId: "chantier-dupont", name: "Chantier Dupont", value: 20_000)],
            forBudget: 5_000,
            compared: 25_000,
            gap: 0
        ))
    }

    @Test("CA4: Compte commun chosen by mistake leaves 2 000 and a gap of −3 000; removed, no gap again")
    func bankBreakdown_ca4_mistakeThenUndone() {
        let both = breakdown(2_500_000, [Self.chantier, Self.commun])
        let undone = breakdown(2_500_000, [Self.chantier])

        #expect(both.deductions.map(\.accountId) == ["chantier-dupont", "compte-commun"])
        #expect([both.forBudget, both.gap] == [2_000, -3_000])
        #expect([undone.forBudget, undone.gap] == [5_000, 0])
    }

    @Test("CA5: deducts the current value, after Menuisier 5 000")
    func bankBreakdown_ca5_deductsTheCurrentValue() {
        let afterMenuisier = Self.separatedAccount("chantier-dupont", "Chantier Dupont", 15_000)

        let result = breakdown(2_500_000, [afterMenuisier])

        #expect(result.deductions.map(\.value) == [15_000])
        #expect([result.forBudget, result.gap] == [10_000, 5_000])
    }

    @Test("an overdrawn separated account is deducted at its negative value")
    func bankBreakdown_overdraft_addsItBack() {
        let overdrawn = Self.separatedAccount("compte-commun", "Compte commun", -500)

        let result = breakdown(2_500_000, [overdrawn])

        #expect([result.forBudget, result.compared, result.gap] == [25_500, 4_500, 20_500])
    }

    @Test("without a chosen account, the step stays as today")
    func bankBreakdown_noChoice_isTodaysStep() throws {
        let realized = try #require(Decimal(string: "-1832.48"))
        let gap = try #require(Decimal(string: "-29.52"))

        let result = AccountReconciliation.bankBreakdown(totalCents: -186_200, realizedBalance: realized, chosen: [])

        #expect(result == .init(bank: -1_862, deductions: [], forBudget: -1_862, compared: realized, gap: gap))
    }

    // MARK: - rankedPointingCandidates

    private static func line(
        _ id: String,
        kind: TransactionKind = .expense,
        amount: Decimal,
        accountId: String? = nil,
        assetId: String? = nil
    ) -> BudgetLine {
        var line = TestDataFactory.createBudgetLine(
            id: id, budgetId: "novembre", name: id, amount: amount, kind: kind, recurrence: .oneOff
        )
        line.accountId = accountId
        line.assetId = assetId
        return line
    }

    private static func real(
        _ id: String,
        kind: TransactionKind = .expense,
        amount: Decimal,
        budgetLineId: String? = nil,
        checkedAt: Date? = nil,
        accountId: String? = nil,
        on date: Date? = nil
    ) -> Transaction {
        var transaction = Transaction(
            id: id, budgetId: "novembre", budgetLineId: budgetLineId, name: id, amount: amount, kind: kind,
            transactionDate: date ?? checked, category: nil, checkedAt: checkedAt, createdAt: date ?? checked,
            updatedAt: date ?? checked
        )
        transaction.accountId = accountId
        return transaction
    }

    private func separated(
        _ lines: [BudgetLine],
        _ transactions: [Transaction] = [],
        accounts: [Asset] = [AccountReconciliationSeparatedTests.chantier]
    ) -> AccountReconciliation.Separated {
        .init(accounts: accounts, lines: lines, transactions: transactions, baseCurrency: .chf, now: Self.now)
    }

    @Test("chosenUncheckedMovements keeps the chosen accounts' unchecked movements, in order")
    func chosenUncheckedMovements_keepsTheChosenAccountsUncheckedOnes() {
        let open = Self.line("open", amount: 0, accountId: "chantier-dupont")
        let done = TestDataFactory.createBudgetLine(
            id: "done", budgetId: "novembre", amount: 0, checkedAt: Self.checked, accountId: "chantier-dupont"
        )
        let commun = Self.line("commun", amount: 0, accountId: "compte-commun")
        let spent = Self.real("spent", amount: 0, accountId: "chantier-dupont")
        let spentOnLine = Self.real("spent-on-line", amount: 0, budgetLineId: "open")
        let paid = Self.real("paid", amount: 0, checkedAt: Self.checked, accountId: "chantier-dupont")
        let other = Self.real("other", amount: 0, accountId: "compte-commun")

        let result = AccountReconciliation.chosenUncheckedMovements(
            separated([commun, open, done], [spent, paid, other, spentOnLine])
        )

        #expect(result.lines.map(\.id) == ["open"])
        #expect(result.transactions.map(\.id) == ["spent", "spent-on-line"])
    }

    @Test("CA8: Carreleur on Chantier Dupont is offered and settles the gap")
    func rankedPointingCandidates_ca8_offersCarreleur() {
        let carreleur = Self.line("carreleur", amount: 3_000, accountId: "chantier-dupont")
        let gap = AccountReconciliation.bankBreakdown(
            totalCents: 2_200_000, realizedBalance: 5_000, chosen: [Self.chantier]
        ).gap
        let pointed = AccountReconciliation.bankBreakdown(
            totalCents: 2_200_000, realizedBalance: 5_000,
            chosen: [Self.separatedAccount("chantier-dupont", "Chantier Dupont", 17_000)]
        )

        #expect(gap == -3_000)
        #expect(AccountReconciliation.rankedPointingCandidates(
            gap: gap, lines: [], transactions: [], separated: separated([carreleur])
        ) == [.init(source: .budgetLine, id: "carreleur", remainingGap: 0)])
        #expect(pointed.gap == 0)
    }

    @Test("a movement of an account not chosen is never offered, even one « Versée sur » a chosen account")
    func rankedPointingCandidates_neverOffersAnAccountNotChosen() {
        let commun = Self.line("commun", amount: 3_000, accountId: "compte-commun")
        let versee = Self.line(
            "versee", kind: .saving, amount: 3_000, accountId: "compte-commun", assetId: "chantier-dupont"
        )

        #expect(AccountReconciliation.rankedPointingCandidates(
            gap: 3_000, lines: [], transactions: [], separated: separated([commun, versee])
        ).isEmpty)
    }

    @Test("a budget Épargne « Versée sur » a chosen account is never offered, nor its real: −500 + 500")
    func rankedPointingCandidates_neverOffersASavingIntoAChosenAccount() {
        let epargne = Self.line("epargne", kind: .saving, amount: 500, assetId: "chantier-dupont")
        let virement = Self.real("virement", kind: .saving, amount: 200, budgetLineId: "epargne")

        #expect(AccountReconciliation.rankedPointingCandidates(
            gap: -500, lines: [epargne], transactions: []
        ) == [.init(source: .budgetLine, id: "epargne", remainingGap: 0)])
        #expect(AccountReconciliation.rankedPointingCandidates(
            gap: -500, lines: [epargne], transactions: [], separated: separated([])
        ).isEmpty)
        #expect(AccountReconciliation.rankedPointingCandidates(
            gap: -200, lines: [epargne], transactions: [virement], separated: separated([])
        ).isEmpty)
    }

    @Test("a budget Dépense « Versée sur » a chosen account is never offered: −1 500 + 1 500")
    func rankedPointingCandidates_neverOffersAnExpenseIntoAChosenAccount() {
        let depense = Self.line("depense", amount: 1_500, assetId: "chantier-dupont")

        #expect(AccountReconciliation.rankedPointingCandidates(
            gap: -1_500, lines: [depense], transactions: []
        ) == [.init(source: .budgetLine, id: "depense", remainingGap: 0)])
        #expect(AccountReconciliation.rankedPointingCandidates(
            gap: -1_500, lines: [depense], transactions: [], separated: separated([])
        ).isEmpty)
    }

    @Test("a separated prévision counts only what it adds over its checked real: −600")
    func rankedPointingCandidates_countsTheSurplusOverACheckedReal() {
        let prevision = Self.line("chantier", amount: 1_000, accountId: "chantier-dupont")
        let acompte = Self.real("acompte", amount: 400, budgetLineId: "chantier", checkedAt: Self.checked)

        #expect(AccountReconciliation.rankedPointingCandidates(
            gap: -600, lines: [], transactions: [], separated: separated([prevision], [acompte])
        ) == [.init(source: .budgetLine, id: "chantier", remainingGap: 0)])
    }

    // MARK: - PUL-388

    private func ids(_ accounts: [Asset]) -> [String] {
        accounts.map(\.id)
    }

    @Test("gapMatchingAccounts names the account worth exactly the gap")
    func gapMatchingAccounts_namesTheAccountWorthTheGap() {
        let offered = [Self.chantier, Self.commun]

        #expect(ids(AccountReconciliation.gapMatchingAccounts(gap: 20_000, offered: offered, chosenIds: [])) == [
            "chantier-dupont"
        ])
        #expect(ids(AccountReconciliation.gapMatchingAccounts(gap: 3_000, offered: offered, chosenIds: [])) == [
            "compte-commun"
        ])
    }

    @Test("gapMatchingAccounts names nobody for a gap of 0 or a cent short, nor an account already chosen")
    func gapMatchingAccounts_namesNobody() throws {
        let offered = [Self.chantier, Self.commun]
        let aCentShort = try #require(Decimal(string: "19999.99"))

        #expect(AccountReconciliation.gapMatchingAccounts(gap: 0, offered: offered, chosenIds: []).isEmpty)
        #expect(AccountReconciliation.gapMatchingAccounts(gap: aCentShort, offered: offered, chosenIds: []).isEmpty)
        #expect(AccountReconciliation.gapMatchingAccounts(
            gap: 20_000, offered: offered, chosenIds: ["chantier-dupont"]
        ).isEmpty)
    }

    @Test("gapMatchingAccounts matches a negative gap with an overdrawn account")
    func gapMatchingAccounts_matchesAnOverdrawnAccount() {
        let overdrawn = Self.separatedAccount("compte-commun", "Compte commun", -500)

        #expect(ids(AccountReconciliation.gapMatchingAccounts(
            gap: -500, offered: [Self.chantier, overdrawn], chosenIds: []
        )) == ["compte-commun"])
    }

    @Test("bankBalance adds the value of the separated accounts it holds, in cents")
    func bankBalance_addsTheHeldAccounts() throws {
        let tenCents = try #require(Decimal(string: "0.1"))
        let twentyCents = try #require(Decimal(string: "0.2"))
        let thirtyCents = try #require(Decimal(string: "0.3"))
        let comptePro = TestDataFactory.makeAsset(id: "compte-pro", latestValue: 5_000)
        let overdrawn = Self.separatedAccount("compte-commun", "Compte commun", -500)

        #expect(AccountReconciliation.bankBalance(of: comptePro, held: [Self.chantier]) == 25_000)
        #expect(AccountReconciliation.bankBalance(of: comptePro, held: []) == 5_000)
        #expect(AccountReconciliation.bankBalance(of: comptePro, held: [overdrawn]) == 4_500)
        #expect(AccountReconciliation.bankBalance(
            of: TestDataFactory.makeAsset(latestValue: tenCents),
            held: [Self.separatedAccount("x", "x", twentyCents)]
        ) == thirtyCents)
    }

    @Test("what is typed at the bank, minus the held account, is « Pour ton budget »")
    func bankBreakdown_forBudgetOfAHolder() {
        #expect(breakdown(2_600_000, [Self.chantier]).forBudget == 6_000)
        #expect(breakdown(1_500_000, [Self.chantier]).forBudget == -5_000)
    }

    @Test("an unchecked movement of October on a chosen account is offered, and listed in « autres à pointer »")
    func rankedPointingCandidates_offersAnEarlierMonth() {
        let october = Self.date("2026-10-14T09:00:00Z")
        let carreleur = Self.real("carreleur", amount: 3_000, accountId: "chantier-dupont", on: october)
        let onCommun = Self.real("carreleur", amount: 3_000, accountId: "compte-commun", on: october)

        #expect(AccountReconciliation.rankedPointingCandidates(
            gap: -3_000, lines: [], transactions: [], separated: separated([], [carreleur])
        ) == [.init(source: .transaction, id: "carreleur", remainingGap: 0)])
        #expect(AccountReconciliation.chosenUncheckedMovements(separated([], [carreleur])).transactions.map(\.id)
            == ["carreleur"])
        #expect(AccountReconciliation.rankedPointingCandidates(
            gap: -3_000, lines: [], transactions: [], separated: separated([], [onCommun])
        ).isEmpty)
    }
}
