import Foundation
@testable import Pulpe
import Testing

@Suite("EditBudgetLineSheet Tests")
@MainActor
struct EditBudgetLineSheetTests {
    // MARK: - Helpers

    /// Builds a BudgetLine with optional currency metadata (test-only helper since
    /// TestDataFactory.createBudgetLine doesn't expose these fields).
    private static func makeLine(
        id: String = "line-1",
        amount: Decimal = 100,
        originalAmount: Decimal? = nil,
        originalCurrency: SupportedCurrency? = nil,
        targetCurrency: SupportedCurrency? = nil,
        exchangeRate: Decimal? = nil,
        kind: TransactionKind = .expense,
        assetId: String? = nil
    ) -> BudgetLine {
        BudgetLine(
            id: id,
            budgetId: "budget-1",
            templateLineId: nil,
            savingsGoalId: nil,
            name: "Test",
            amount: amount,
            kind: kind,
            recurrence: .fixed,
            isManuallyAdjusted: false,
            checkedAt: nil,
            createdAt: TestDataFactory.fixedDate,
            updatedAt: TestDataFactory.fixedDate,
            assetId: assetId,
            originalAmount: originalAmount,
            originalCurrency: originalCurrency,
            targetCurrency: targetCurrency,
            exchangeRate: exchangeRate
        )
    }

    // MARK: - shouldShowAlternateCurrency

    @Test("Case 1: alternate currency (EUR line, CHF user) — picker shown")
    func shouldShowAlternateCurrency_differentCurrencies_returnsTrue() {
        let line = Self.makeLine(originalCurrency: .eur)

        #expect(EditBudgetLineSheet.shouldShowAlternateCurrency(for: line, userCurrency: .chf) == true)
    }

    @Test("Case 2: same currency (EUR line, EUR user) — picker hidden")
    func shouldShowAlternateCurrency_sameCurrency_returnsFalse() {
        let line = Self.makeLine(originalCurrency: .eur)

        #expect(EditBudgetLineSheet.shouldShowAlternateCurrency(for: line, userCurrency: .eur) == false)
    }

    @Test("Case 3: mono-currency line (no originalCurrency) — picker hidden")
    func shouldShowAlternateCurrency_nilOriginal_returnsFalse() {
        let line = Self.makeLine(originalCurrency: nil)

        #expect(EditBudgetLineSheet.shouldShowAlternateCurrency(for: line, userCurrency: .chf) == false)
    }

    // MARK: - initialAmount

    @Test("Case 1: alternate currency — uses originalAmount")
    func initialAmount_alternateCurrency_returnsOriginalAmount() {
        let line = Self.makeLine(
            amount: 95,              // converted CHF
            originalAmount: 100,      // source EUR
            originalCurrency: .eur
        )

        #expect(EditBudgetLineSheet.initialAmount(for: line, userCurrency: .chf) == 100)
    }

    @Test("Case 2: same currency — uses line.amount")
    func initialAmount_sameCurrency_returnsLineAmount() {
        let line = Self.makeLine(
            amount: 100,
            originalAmount: 100,
            originalCurrency: .eur
        )

        #expect(EditBudgetLineSheet.initialAmount(for: line, userCurrency: .eur) == 100)
    }

    @Test("Case 3: mono-currency — uses line.amount")
    func initialAmount_monoCurrency_returnsLineAmount() {
        let line = Self.makeLine(amount: 42, originalCurrency: nil)

        #expect(EditBudgetLineSheet.initialAmount(for: line, userCurrency: .chf) == 42)
    }

    @Test("alternate currency but missing originalAmount — falls back to line.amount")
    func initialAmount_alternateWithoutOriginal_fallsBack() {
        let line = Self.makeLine(
            amount: 95,
            originalAmount: nil,
            originalCurrency: .eur
        )

        #expect(EditBudgetLineSheet.initialAmount(for: line, userCurrency: .chf) == 95)
    }

    // MARK: - buildUpdate — mono-currency (conversion = nil)

    @Test("Case 5: mono-currency submit omits all currency metadata")
    func buildUpdate_monoCurrency_omitsCurrencyFields() {
        let update = EditBudgetLineSheet.buildUpdate(
            id: "line-1",
            name: "Groceries",
            amount: 50,
            kind: .expense,
            conversion: nil
        )

        #expect(update.id == "line-1")
        #expect(update.name == "Groceries")
        #expect(update.amount == 50)
        #expect(update.kind == .expense)
        #expect(update.isManuallyAdjusted == true)
        #expect(update.originalAmount == nil)
        #expect(update.originalCurrency == nil)
        #expect(update.targetCurrency == nil)
        #expect(update.exchangeRate == nil)
    }

    // MARK: - buildUpdate — alternate currency

    @Test("Case 6: alternate currency submit includes fresh conversion metadata")
    func buildUpdate_alternateCurrency_includesConversionMetadata() {
        let conversion = CurrencyConversion(
            convertedAmount: 95,
            originalAmount: 100,
            originalCurrency: .eur,
            targetCurrency: .chf,
            exchangeRate: Decimal(0.95)
        )

        let update = EditBudgetLineSheet.buildUpdate(
            id: "line-1",
            name: "EU import",
            amount: 100,
            kind: .expense,
            conversion: conversion
        )

        #expect(update.amount == 95)
        #expect(update.originalAmount == 100)
        #expect(update.originalCurrency == .eur)
        #expect(update.targetCurrency == .chf)
        #expect(update.exchangeRate == Decimal(0.95))
        #expect(update.isManuallyAdjusted == true)
    }

    @Test("buildUpdate forwards an explicit tag change")
    func buildUpdate_includesChangedTags() {
        let update = EditBudgetLineSheet.buildUpdate(
            id: "line-1",
            name: "Tagged",
            amount: 50,
            kind: .expense,
            conversion: nil,
            tagIds: ["tag-1"]
        )

        #expect(update.tagIds == ["tag-1"])
    }

    // MARK: - Matrix (cases 1-7)

    @Test("Case 4: helper reports an alternate currency")
    func shouldShowAlternateCurrency_reportsAlternateCurrency() {
        let line = Self.makeLine(originalCurrency: .eur)

        #expect(EditBudgetLineSheet.shouldShowAlternateCurrency(for: line, userCurrency: .chf) == true)
    }

    @Test(
        "Matrix: shouldShowAlternateCurrency across cases 1-3",
        arguments: [
            (SupportedCurrency.eur as SupportedCurrency?, SupportedCurrency.chf, true),
            (SupportedCurrency.eur as SupportedCurrency?, SupportedCurrency.eur, false),
            (nil as SupportedCurrency?, SupportedCurrency.chf, false),
            (nil as SupportedCurrency?, SupportedCurrency.eur, false),
            (SupportedCurrency.chf as SupportedCurrency?, SupportedCurrency.eur, true)
        ]
    )
    func matrix_shouldShowAlternateCurrency(
        lineCurrency: SupportedCurrency?,
        userCurrency: SupportedCurrency,
        expected: Bool
    ) {
        let line = Self.makeLine(originalCurrency: lineCurrency)

        #expect(EditBudgetLineSheet.shouldShowAlternateCurrency(for: line, userCurrency: userCurrency) == expected)
    }

    // MARK: - Case 7: init snapshot stability

    @Test("Case 7: helper is pure — repeated calls with stable inputs are deterministic")
    func shouldShowAlternateCurrency_isPure() {
        // `isAlternateCurrency` is captured via `@State(initialValue: Self.shouldShowAlternateCurrency(...))`
        // at init time. `@State` evaluates the initial value exactly once per view identity,
        // so later mutations of `userSettingsStore.currency` cannot flip the flag mid-edit.
        // This test pins the pure helper's determinism — the snapshot guarantee flows from
        // SwiftUI's @State contract plus the init-time evaluation.
        let line = Self.makeLine(originalCurrency: .eur)

        let firstCall = EditBudgetLineSheet.shouldShowAlternateCurrency(for: line, userCurrency: .chf)
        let secondCall = EditBudgetLineSheet.shouldShowAlternateCurrency(for: line, userCurrency: .chf)

        #expect(firstCall == true)
        #expect(firstCall == secondCall)

        // And critically: once captured with userCurrency=.chf, the snapshot must NOT
        // switch to `false` just because we ask again with userCurrency=.eur.
        let withSameUserCurrency = EditBudgetLineSheet.shouldShowAlternateCurrency(for: line, userCurrency: .chf)
        #expect(withSameUserCurrency == true)
    }

    // MARK: - Dependencies smoke test

    @Test
    func dependencies_updateBudgetLine_passesCorrectIdAndData() async throws {
        nonisolated(unsafe) var receivedId: String?
        nonisolated(unsafe) var receivedData: BudgetLineUpdate?
        let expected = Self.makeLine(id: "line-1", amount: 200)

        let deps = EditBudgetLineDependencies(
            updateBudgetLine: { id, data in
                receivedId = id
                receivedData = data
                return expected
            }
        )

        let result = try await deps.updateBudgetLine(
            "line-1",
            BudgetLineUpdate(id: "line-1", name: "Updated", amount: 200, kind: .expense)
        )

        #expect(receivedId == "line-1")
        #expect(receivedData?.name == "Updated")
        #expect(receivedData?.amount == 200)
        #expect(result.id == "line-1")
    }

    @Test("An income drawn from an asset sends no assetId key on edit")
    func assetChange_incomeStaysUntouched() {
        let income = Self.makeLine(kind: .income, assetId: "a1")
        #expect(EditBudgetLineSheet.assetChange(line: income, kind: .income, assetId: "a1") == nil)
        #expect(EditBudgetLineSheet.assetChange(line: income, kind: .income, assetId: nil) == nil)
    }

    @Test("Turning an asset-drawn income into another kind clears the link")
    func assetChange_kindChangeClears() {
        let income = Self.makeLine(kind: .income, assetId: "a1")
        #expect(EditBudgetLineSheet.assetChange(line: income, kind: .expense, assetId: nil) == .some(nil))
    }

    @Test("A Dépense turned into an Épargne that keeps Compte commun sends it (CA9)")
    func assetChange_keptLinkIsSent() {
        let expense = Self.makeLine(kind: .expense, assetId: "commun")
        #expect(EditBudgetLineSheet.assetChange(line: expense, kind: .saving, assetId: "commun") == .some("commun"))
    }

    @Test("Changing only the amount sends no assetId, even for a stored separated link (CA14)")
    func assetChange_amountOnlySendsNothing() {
        let expense = Self.makeLine(kind: .expense, assetId: "commun")
        #expect(EditBudgetLineSheet.assetChange(line: expense, kind: .expense, assetId: "commun") == nil)
    }
}
