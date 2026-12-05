import Foundation
@testable import Pulpe
import Testing

/// Chantier Dupont's money still in the bank balance, and what earlier months left to point (PUL-388).
@MainActor
struct ReconcileHeldAccountsTests {
    private static let now = ISO8601DateFormatter().date(from: "2026-11-12T10:00:00Z") ?? .distantPast
    private static let entry = ISO8601DateFormatter().date(from: "2026-11-01T08:00:00Z") ?? .distantPast

    private static func account(_ id: String, _ name: String, _ value: Decimal) -> Asset {
        TestDataFactory.makeAsset(
            id: id, name: name, latestValue: value, latestRecordedAt: entry, separatedFromBudget: true
        )
    }

    private static let chantier = account("chantier", "Chantier Dupont", 20_000)
    private static let commun = account("commun", "Compte commun", 3_000)

    private static func line(_ id: String, amount: Decimal, accountId: String) -> BudgetLine {
        var line = TestDataFactory.createBudgetLine(
            id: id, budgetId: "budget-current", name: id, amount: amount, recurrence: .oneOff
        )
        line.accountId = accountId
        return line
    }

    private func makeSeparatedFlow(
        _ bank: String, chosen: [String], comparedYear: Int? = nil
    ) -> ReconcileAccountsFlow {
        let flow = ReconcileAccountsFlow(
            budgetId: "budget-current", entryName: "Écart avec mes comptes",
            createTransaction: { _ in throw CancellationError() }, onAdjustmentCreated: { _ in },
            onCompleted: { _ in }, separatedAccounts: [Self.chantier, Self.commun],
            comparedYear: comparedYear, now: { Self.now }
        )
        flow.accounts[0].amountText = bank
        chosen.forEach(flow.toggleSeparated)
        flow.compare()
        return flow
    }

    // MARK: - The gap equals a separated account

    @Test("an unchecked Chantier Dupont worth the 20 000 gap is asked about, and « Oui, le retirer » closes it")
    func gapMatches_offersTheAccountWorthTheGap_andTakingItClosesTheGap() async throws {
        let flow = makeSeparatedFlow("25000", chosen: [])
        let opened = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: []))
        #expect(opened.gap == 20_000)
        #expect(opened.gapMatches.map(\.id) == ["chantier"])

        await flow.take(id: "chantier") { [Self.chantier] }

        let taken = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: []))
        #expect(taken.gap == 0)
        #expect(taken.gapMatches.isEmpty)
        #expect(flow.chosenSeparatedIds == ["chantier"])
    }

    @Test("no question when the gap is another amount, a chosen account, or nothing")
    func gapMatches_staysEmptyOtherwise() throws {
        #expect(try #require(makeSeparatedFlow("25001", chosen: []).comparison(
            realizedBalance: 5_000, lines: [], transactions: []
        )).gapMatches.isEmpty)
        #expect(try #require(makeSeparatedFlow("5000", chosen: []).comparison(
            realizedBalance: 5_000, lines: [], transactions: []
        )).gapMatches.isEmpty)
        #expect(try #require(makeSeparatedFlow("30000", chosen: ["chantier"]).comparison(
            realizedBalance: 5_000, lines: [], transactions: []
        )).gapMatches.isEmpty)
    }

    @Test("the question is worded for one balance row or several, and without the amount when hidden")
    func gapMatchQuestion_wording() {
        let value = Self.chantier.latestValue.asInlineCurrency(.chf)
        #expect(ReconcileAccountsFlow.gapMatchQuestion(
            for: Self.chantier, currency: .chf, hidesAmounts: false, manyBalanceRows: false
        ) == AppLocale.string("Chantier Dupont vaut \(value) : son argent est sur ce compte ?"))
        #expect(ReconcileAccountsFlow.gapMatchQuestion(
            for: Self.chantier, currency: .chf, hidesAmounts: false, manyBalanceRows: true
        ) == AppLocale.string("Chantier Dupont vaut \(value) : son argent est sur un de ces comptes ?"))
        #expect(ReconcileAccountsFlow.gapMatchQuestion(
            for: Self.chantier, currency: .chf, hidesAmounts: true, manyBalanceRows: true
        ) == AppLocale.string("Chantier Dupont a la valeur de l'écart : son argent est sur un de ces comptes ?"))
        #expect(ReconcileAccountsFlow.gapMatchQuestion(
            for: Self.chantier, currency: .chf, hidesAmounts: true, manyBalanceRows: false
        ) == AppLocale.string("Chantier Dupont a la valeur de l'écart : son argent est sur ce compte ?"))
    }

    @Test("an overdrawn account is named with the true minus of the comparison")
    func gapMatchQuestion_overdrawnTakesATrueMinus() {
        let overdrawn = Self.account("chantier", "Chantier Dupont", -500)
        #expect(ReconcileAccountsFlow.gapMatchQuestion(
            for: overdrawn, currency: .chf, hidesAmounts: false, manyBalanceRows: false
        ).contains("\u{2212}500.00\u{00A0}CHF"))
    }

    @Test("each « Oui, le retirer » names its account once several are asked about")
    func takeButtonLabel_namesTheAccountAmongSeveral() {
        #expect(
            ReconcileAccountsFlow.takeButtonLabel(for: Self.chantier, among: 1) == AppLocale.string("Oui, le retirer")
        )
        #expect(ReconcileAccountsFlow.takeButtonLabel(for: Self.chantier, among: 2)
            == AppLocale.string("\(AppLocale.string("Oui, le retirer")), Chantier Dupont"))
    }

    // MARK: - Earlier months (PUL-388)

    private static func earlierMonth(
        _ month: Int, year: Int = 2026, accountId: String = "chantier"
    ) -> EarlierSeparatedMonth {
        EarlierSeparatedMonth(
            budgetId: "budget-\(month)", month: month, year: year,
            separatedAccounts: [SeparatedAccountMovements(
                accountId: accountId, accountName: accountId,
                budgetLines: [line("carreleur", amount: 3_000, accountId: accountId)], transactions: []
            )]
        )
    }

    @Test("October's unpointed Carreleur is offered with its month, no « Prévue ce mois », and settles 22 000")
    func earlier_offersTheChosenAccountsItem_withItsMonth() async throws {
        let flow = makeSeparatedFlow("22000", chosen: ["chantier"], comparedYear: 2026)
        await flow.loadEarlier { [Self.earlierMonth(10)] }

        let comparison = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: []))
        let row = try #require(comparison.suggestions.first)
        #expect(comparison.gap == -3_000)
        #expect(row.id == "bl-carreleur")
        #expect(row.isExact)
        #expect(row.origin == .earlierPlanned)
        #expect(flow.title(of: row) == AppLocale.string("carreleur, \(Formatters.monthNameInText(for: 10))"))
    }

    @Test("an earlier row's circle is read with its month, pointed or not")
    func pointLabel_carriesTheMonth() async throws {
        let flow = makeSeparatedFlow("22000", chosen: ["chantier"], comparedYear: 2026)
        await flow.loadEarlier { [Self.earlierMonth(10)] }
        let row = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: [])?.suggestions.first)
        let title = flow.title(of: row)

        #expect(flow.pointLabel(of: row, isChecked: false) == AppLocale.string("Pointer \(title)"))
        #expect(flow.pointLabel(of: row, isChecked: true) == AppLocale.string("\(title), pointé"))
        #expect(title.contains(Formatters.monthNameInText(for: 10)))
    }

    @Test("another year says its year, the compared month's own year does not")
    func earlier_titleSaysTheYearOnlyWhenItDiffers() async throws {
        let flow = makeSeparatedFlow("22000", chosen: ["chantier"], comparedYear: 2026)
        await flow.loadEarlier { [Self.earlierMonth(10, year: 2025)] }

        let row = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: [])?.suggestions.first)

        let october = Formatters.monthNameInText(for: 10)
        #expect(flow.title(of: row) == AppLocale.string("carreleur, \(october) 2025"))
    }

    @Test("an earlier item of an account that is not chosen is never offered")
    func earlier_neverOffersAnAccountNotChosen() async throws {
        let flow = makeSeparatedFlow("22000", chosen: ["chantier"])
        await flow.loadEarlier { [Self.earlierMonth(10, accountId: "commun")] }

        let comparison = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: []))

        #expect(comparison.suggestions.isEmpty)
        #expect(flow.separatedItems(in: [], currency: .chf).isEmpty)
    }
}
