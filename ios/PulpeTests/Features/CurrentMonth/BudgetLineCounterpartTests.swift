import Foundation
@testable import Pulpe
import Testing

@Suite("Budget line counterpart")
struct BudgetLineCounterpartTests {
    private static let assets = [
        "own": TestDataFactory.makeAsset(id: "own", name: "Pilier 3a"),
        "owe": TestDataFactory.makeAsset(id: "owe", name: "Crédit auto", direction: .owe),
    ]

    private func counterpart(
        kind: TransactionKind, assetId: String?, goalId: String? = nil, language: String = "fr"
    ) -> String? {
        let base = TestDataFactory.createBudgetLine(kind: kind)
        var line = BudgetLine(
            id: base.id,
            budgetId: base.budgetId,
            templateLineId: nil,
            savingsGoalId: goalId,
            name: base.name,
            amount: base.amount,
            kind: kind,
            recurrence: base.recurrence,
            isManuallyAdjusted: false,
            checkedAt: nil,
            createdAt: base.createdAt,
            updatedAt: base.updatedAt,
            isRollover: false,
            rolloverSourceBudgetId: nil
        )
        line.assetId = assetId
        return BudgetLineCounterpart.of(line: line, assetsById: Self.assets, locale: Locale(identifier: language))?.text
    }

    @Test("the label follows the kind and the side of the linked account")
    func labelFollowsKindAndSide() {
        #expect(counterpart(kind: .saving, assetId: "own") == "Versée sur · Pilier 3a")
        #expect(counterpart(kind: .expense, assetId: "owe") == "Dette remboursée · Crédit auto")
        #expect(counterpart(kind: .income, assetId: "own") == "Pris sur · Pilier 3a")
    }

    @Test("a linked income reads like the web's « Pris sur », not like the form's", arguments: [
        ("fr", "Pris sur"), ("de", "Geholt von"), ("it", "Presa da"),
    ])
    func incomeLabelMatchesTheWeb(language: String, expected: String) {
        #expect(counterpart(kind: .income, assetId: "own", language: language) == "\(expected) · Pilier 3a")
    }

    @Test("nothing without a found account, nor when a goal fills the fact")
    func absentWhenUnlinkedOrGoalFact() {
        #expect(counterpart(kind: .saving, assetId: nil) == nil)
        #expect(counterpart(kind: .saving, assetId: "missing") == nil)
        // Tied to a goal before the goals are loaded: the account never shows first, then gives way.
        #expect(counterpart(kind: .saving, assetId: "own", goalId: "japon") == nil)
    }
}
