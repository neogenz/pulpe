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

    // MARK: - isInAlternateCurrency

    @Test("Case 1: alternate currency (EUR line, CHF user) — picker shown")
    func isInAlternateCurrency_differentCurrencies_returnsTrue() {
        let line = Self.makeLine(originalCurrency: .eur)

        #expect(line.isInAlternateCurrency(for: .chf) == true)
    }

    @Test("Case 2: same currency (EUR line, EUR user) — picker hidden")
    func isInAlternateCurrency_sameCurrency_returnsFalse() {
        let line = Self.makeLine(originalCurrency: .eur)

        #expect(line.isInAlternateCurrency(for: .eur) == false)
    }

    @Test("Case 3: mono-currency line (no originalCurrency) — picker hidden")
    func isInAlternateCurrency_nilOriginal_returnsFalse() {
        let line = Self.makeLine(originalCurrency: nil)

        #expect(line.isInAlternateCurrency(for: .chf) == false)
    }

    // MARK: - editableAmount

    @Test("Case 1: alternate currency — uses originalAmount")
    func editableAmount_alternateCurrency_returnsOriginalAmount() {
        let line = Self.makeLine(
            amount: 95,              // converted CHF
            originalAmount: 100,      // source EUR
            originalCurrency: .eur
        )

        #expect(line.editableAmount(for: .chf) == 100)
    }

    @Test("Case 2: same currency — uses line.amount")
    func editableAmount_sameCurrency_returnsLineAmount() {
        let line = Self.makeLine(
            amount: 100,
            originalAmount: 100,
            originalCurrency: .eur
        )

        #expect(line.editableAmount(for: .eur) == 100)
    }

    @Test("Case 3: mono-currency — uses line.amount")
    func editableAmount_monoCurrency_returnsLineAmount() {
        let line = Self.makeLine(amount: 42, originalCurrency: nil)

        #expect(line.editableAmount(for: .chf) == 42)
    }

    @Test("alternate currency but missing originalAmount — falls back to line.amount")
    func editableAmount_alternateWithoutOriginal_fallsBack() {
        let line = Self.makeLine(
            amount: 95,
            originalAmount: nil,
            originalCurrency: .eur
        )

        #expect(line.editableAmount(for: .chf) == 95)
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
    func isInAlternateCurrency_reportsAlternateCurrency() {
        let line = Self.makeLine(originalCurrency: .eur)

        #expect(line.isInAlternateCurrency(for: .chf) == true)
    }

    @Test(
        "Matrix: isInAlternateCurrency across cases 1-3",
        arguments: [
            (SupportedCurrency.eur as SupportedCurrency?, SupportedCurrency.chf, true),
            (SupportedCurrency.eur as SupportedCurrency?, SupportedCurrency.eur, false),
            (nil as SupportedCurrency?, SupportedCurrency.chf, false),
            (nil as SupportedCurrency?, SupportedCurrency.eur, false),
            (SupportedCurrency.chf as SupportedCurrency?, SupportedCurrency.eur, true)
        ]
    )
    func matrix_isInAlternateCurrency(
        lineCurrency: SupportedCurrency?,
        userCurrency: SupportedCurrency,
        expected: Bool
    ) {
        let line = Self.makeLine(originalCurrency: lineCurrency)

        #expect(line.isInAlternateCurrency(for: userCurrency) == expected)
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
