import Foundation
@testable import Pulpe
import Testing

/// The Home row used to spell its recurrence out — but only while nothing had
/// been spent on it. These lock the fix: the word leaves the text in every
/// state, so the glyph beside it is the single place the provenance is stated.
@Suite("Budget line row presentation")
struct BudgetLineRowPresentationTests {
    private func consumption(allocated: Decimal, available: Decimal, percentage: Double) -> BudgetFormulas.Consumption {
        BudgetFormulas.Consumption(allocated: allocated, available: available, percentage: percentage)
    }

    @Test(
        "the tertiary text never spells the recurrence out, consumed or not",
        arguments: [TransactionRecurrence.fixed, .oneOff]
    )
    func tertiaryText_whateverTheState_omitsTheRecurrenceWord(recurrence: TransactionRecurrence) {
        let line = TestDataFactory.createBudgetLine(amount: 1450, recurrence: recurrence)

        let untouched = BudgetLineRow.tertiaryText(
            line: line,
            consumption: consumption(allocated: 0, available: 1450, percentage: 0),
            currency: .chf
        )
        let consumed = BudgetLineRow.tertiaryText(
            line: line,
            consumption: consumption(allocated: 180, available: 1270, percentage: 12),
            currency: .chf
        )

        // Both states must actually say something: a regression to `nil` would satisfy
        // a bare `!contains` on either of them without stating anything at all.
        #expect(untouched == "sur \(Decimal(1450).asCurrency(.chf))")
        #expect(consumed == "\(Decimal(180).asCurrency(.chf)) dépensés · 12 % utilisé")
        for text in [untouched, consumed] {
            #expect(text?.contains(recurrence.label) == false)
        }
    }

    @Test("an untouched expense still states what it was planned for")
    func tertiaryText_whenUntouchedExpense_statesThePlannedAmount() {
        let line = TestDataFactory.createBudgetLine(amount: 1450, kind: .expense)
        // Grouping and decimal separators follow the simulator's region, so the
        // assertion holds the sentence, never the digits.
        let text = BudgetLineRow.tertiaryText(
            line: line,
            consumption: consumption(allocated: 0, available: 1450, percentage: 0),
            currency: .chf
        )

        #expect(text == "sur \(Decimal(1450).asCurrency(.chf))")
        #expect(text?.hasPrefix("sur ") == true)
    }

    /// « Une fois » is the case that matters: with no sentence and no `repeat` glyph either,
    /// the tertiary line has nothing at all to draw, and the row must drop it rather than
    /// keep an empty one — the `VStack` pads an empty child on both sides.
    @Test(
        "an untouched income or saving says nothing on the tertiary line",
        arguments: [TransactionKind.income, .saving],
        [TransactionRecurrence.fixed, .oneOff]
    )
    func tertiaryText_whenUntouchedIncomeOrSaving_returnsNil(
        kind: TransactionKind,
        recurrence: TransactionRecurrence
    ) {
        let line = TestDataFactory.createBudgetLine(amount: 4200, kind: kind, recurrence: recurrence)

        #expect(
            BudgetLineRow.tertiaryText(
                line: line,
                consumption: consumption(allocated: 0, available: 4200, percentage: 0),
                currency: .chf
            ) == nil
        )
    }

    @Test("a consumed income says what it received, like any other kind")
    func tertiaryText_whenConsumedIncome_fallsBackOnTheConsumptionSummary() {
        let line = TestDataFactory.createBudgetLine(amount: 4200, kind: .income)

        #expect(
            BudgetLineRow.tertiaryText(
                line: line,
                consumption: consumption(allocated: 4200, available: 0, percentage: 100),
                currency: .chf
            ) == "\(Decimal(4200).asCurrency(.chf)) dépensés · 100 % utilisé"
        )
    }
}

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
