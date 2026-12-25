import Foundation
@testable import Pulpe
import Testing

@Suite("ToPointPresentation")
struct ToPointPresentationTests {
    @Test func pointedNow_requiresPointedHereAndStillChecked() {
        #expect(ToPointPresentation.isPointedNow(pointedHere: ["a"], id: "a", isChecked: true))
        // Un-pointed or undone: the row is no longer checked.
        #expect(!ToPointPresentation.isPointedNow(pointedHere: ["a"], id: "a", isChecked: false))
        #expect(!ToPointPresentation.isPointedNow(pointedHere: [], id: "a", isChecked: true))
    }

    // Same 42.00 for the purchase and its refund: only the `+` tells them apart.
    @Test func amountText_keepsThePlusOfAnIncomeOnly() {
        #expect(PointRow.amountText("42.00", isIncome: true) == "+42.00")
        #expect(PointRow.amountText("42.00", isIncome: false) == "42.00")
    }

    private func fact(for line: BudgetLine, spent: Decimal? = nil) -> ToPointPresentation.LineFact {
        let transactions = spent.map {
            [TestDataFactory.createTransaction(budgetLineId: line.id, amount: $0, kind: line.kind)]
        } ?? []
        let consumption = BudgetFormulas.calculateConsumption(for: line, transactions: transactions)
        return ToPointPresentation.lineFact(for: line, consumption: consumption, currency: .chf)
    }

    @Test func lineFact_saysTheOverrunThenWhatIsLeft() {
        let line = TestDataFactory.createBudgetLine(amount: 100)
        #expect(fact(for: line, spent: 130) == .init(
            text: "\(Decimal(30).asAmount(for: .chf)) au-delà du prévu", isOverrun: true, hasAmount: true
        ))
        #expect(fact(for: line, spent: 40) == .init(
            text: "Reste \(Decimal(60).asAmount(for: .chf))", isOverrun: false, hasAmount: true
        ))
    }

    @Test func lineFact_withoutMovement_saysTheRhythm() {
        #expect(fact(for: TestDataFactory.createBudgetLine()) == .init(text: "Chaque mois", isOverrun: false))
        let saving = TestDataFactory.createBudgetLine(kind: .saving, recurrence: .oneOff)
        #expect(fact(for: saving) == .init(text: "Épargne · une fois", isOverrun: false))
        var spread = TestDataFactory.createBudgetLine(recurrence: .oneOff)
        spread.spreadGroupId = UUID()
        #expect(fact(for: spread) == .init(text: "Lissé", isOverrun: false))
    }
}
