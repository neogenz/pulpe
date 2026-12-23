import Foundation
@testable import Pulpe
import Testing

@Suite("« Suivi du budget » in lines")
struct RealizedBalancePresentationTests {
    /// Income 5'000, spending 3'000 and savings 500 planned, 100 carried over.
    private func presentation(
        income: Decimal, expenses: Decimal, savings: Decimal, checked: Int = 3,
        locale: Locale = AppLocale.currentUILocale
    ) -> RealizedBalancePresentation {
        RealizedBalancePresentation(
            metrics: .init(
                totalIncome: 5000, totalExpenses: 3500, totalSavings: 500, available: 5100,
                endingBalance: 1600, remaining: 1600, rollover: 100
            ),
            realizedMetrics: .init(
                realizedIncome: income, realizedExpenses: expenses, realizedBalance: 100 + income - expenses,
                checkedItemsCount: checked, totalItemsCount: 10, checkedSavingsAmount: savings
            ),
            locale: locale
        )
    }

    @Test("the lines lead from the pointed balance to the disponible, to the cent")
    func rowsAddUp() {
        let rows = presentation(income: 4000, expenses: 1200.55, savings: 200).rows

        #expect(rows.map(\.title) == ["Pointé", "À recevoir", "À venir"])
        #expect(rows.map(\.amount) == [2899.45, 1000, -2299.45])
        #expect(rows.map(\.amount).reduce(0, +) == 1600)
        #expect(rows.last?.caption == "Dépenses et épargne")
    }

    /// Months to come are « In arrivo » in Italian: said of money, it reads as money coming in.
    @Test(arguments: [("de", "Geht noch ab"), ("en", "To go out"), ("it", "In uscita")])
    func moneyStillToGoOut_neverReadsAsMoneyComingIn(language: String, expected: String) {
        let rows = presentation(income: 5000, expenses: 1200, savings: 200, locale: Locale(identifier: language)).rows
        #expect(rows.last?.title == expected)
    }

    @Test("the count agrees with one item and with none")
    func pointedCaption() {
        #expect(presentation(income: 0, expenses: 0, savings: 0, checked: 2).rows[0].caption
            == "2 pointées, 8 à pointer")
        #expect(presentation(income: 0, expenses: 0, savings: 0, checked: 1).rows[0].caption
            == "1 pointée, 9 à pointer")
        let empty = RealizedBalancePresentation(
            metrics: .init(
                totalIncome: 0, totalExpenses: 0, totalSavings: 0, available: 0,
                endingBalance: 0, remaining: 0, rollover: 0
            ),
            realizedMetrics: .init(
                realizedIncome: 0, realizedExpenses: 0, realizedBalance: 0,
                checkedItemsCount: 0, totalItemsCount: 0, checkedSavingsAmount: 0
            )
        )
        #expect(empty.rows.map(\.caption) == [nil])
    }

    /// The salary planned, pointed, and received by a pointed movement under it is one salary, not two.
    @Test("a planned income pointed with its movement counts once")
    func pointedIncomeWithItsMovement_countsOnce() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "salary", amount: 5000, kind: .income, isChecked: true),
            TestDataFactory.createBudgetLine(id: "rent", amount: 1500),
        ]
        let received = TestDataFactory.createTransaction(
            budgetLineId: "salary", amount: 5000, kind: .income, isChecked: true
        )
        let rows = RealizedBalancePresentation(
            metrics: BudgetFormulas.calculateAllMetrics(budgetLines: lines, transactions: [received]),
            realizedMetrics: BudgetFormulas.calculateRealizedMetrics(budgetLines: lines, transactions: [received])
        ).rows

        #expect(rows.map(\.title) == ["Pointé", "À venir"])
        #expect(rows.map(\.amount) == [5000, -1500])
        #expect(rows.last?.caption == "Dépenses et épargne")
    }

    @Test("a month entirely pointed has nothing to come")
    func settledMonth() {
        let rows = presentation(income: 5000, expenses: 3500, savings: 500).rows

        #expect(rows.map(\.title) == ["Pointé"])
        #expect(rows[0].amount == 1600)
    }

    @Test("spending is over its plan alone, the savings pointed beside it do not count")
    func overrun() {
        #expect(presentation(income: 5000, expenses: 3500, savings: 500).overrun == 0)
        #expect(presentation(income: 5000, expenses: 3520, savings: 500).overrun == 20)
        #expect(presentation(income: 5000, expenses: 3500, savings: 480).overrun == 20)
        #expect(presentation(income: 5000, expenses: 3500.004, savings: 500).overrun == 0)
    }

    @Test("a bar is full past its plan, and with spending no prévision planned")
    func progress() {
        #expect(RealizedBalancePresentation.progress(50, of: 200) == 0.25)
        #expect(RealizedBalancePresentation.progress(300, of: 200) == 1)
        #expect(RealizedBalancePresentation.progress(10, of: 0) == 1)
        #expect(RealizedBalancePresentation.progress(0, of: 0) == 0)
    }
}
