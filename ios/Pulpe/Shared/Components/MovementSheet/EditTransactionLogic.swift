import Foundation

/// Pure helpers for the edit-transaction flow. Lives in an `enum` namespace so
/// every call site goes through type-checked static methods, and unit tests can
/// exercise validation / shape logic without bootstrapping a SwiftUI view.
enum EditTransactionLogic {
    /// Returns `true` when the transaction was captured in a foreign currency
    /// (i.e. its `originalCurrency` differs from the user's display currency).
    /// Drives the read-only currency picker shown above the amount field.
    static func shouldShowAlternateCurrency(
        for transaction: Transaction,
        userCurrency: SupportedCurrency
    ) -> Bool {
        guard let txCurrency = transaction.originalCurrency else { return false }
        return txCurrency != userCurrency
    }

    /// Initial amount surfaced in the editor. For FX transactions, prefer the
    /// `originalAmount` so the user edits in the currency they originally used.
    /// Falls back to the converted `transaction.amount` otherwise.
    static func initialAmount(
        for transaction: Transaction,
        userCurrency: SupportedCurrency
    ) -> Decimal {
        if shouldShowAlternateCurrency(for: transaction, userCurrency: userCurrency),
           let originalAmount = transaction.originalAmount {
            return originalAmount
        }
        return transaction.amount
    }

    /// A transaction funded by a savings goal stays an income, whether its link is
    /// still active or broken (PUL-329). A transaction allocated to a forecast may
    /// only take the kind of that forecast (PUL-362). The server rejects any other
    /// kind in both cases, and the origin can never be re-pointed, so the editor
    /// freezes the type instead of offering a choice that would mostly come back as
    /// an error. Amount, name, date and tags stay editable.
    static func isKindEditable(for transaction: Transaction) -> Bool {
        transaction.savingsGoalSource == nil && transaction.budgetLineId == nil
    }

    /// « Reporter » follows « Déjà sur mon compte » as it stands in the sheet: switching it on
    /// hides the button. A movement already pointed stays put until the sheet saves it unpointed,
    /// because the server refuses to postpone a pointed movement.
    static func canPostpone(_ transaction: Transaction, isCheckedInSheet: Bool) -> Bool {
        transaction.budgetLineId == nil && transaction.checkedAt == nil && !isCheckedInSheet
    }

    static func isFormValid(name: String, amount: Decimal?, isLoading: Bool) -> Bool {
        guard let amount, amount > 0 else { return false }
        return !name.trimmingCharacters(in: .whitespaces).isEmpty && !isLoading
    }

    /// Builds the API payload for the update call. When `conversion` is `nil`
    /// the payload omits all currency metadata (mono-currency edit). When
    /// present, it mirrors the conversion onto the wire format so the server
    /// stores both legs (original + converted) and the cached FX rate.
    static func buildUpdate(
        name: String,
        amount: Decimal,
        kind: TransactionKind,
        transactionDate: Date,
        conversion: CurrencyConversion?,
        tagIds: [String]? = nil
    ) -> TransactionUpdate {
        guard let conversion else {
            return TransactionUpdate(
                name: name,
                amount: amount,
                kind: kind,
                transactionDate: transactionDate,
                tagIds: tagIds
            )
        }
        return TransactionUpdate(
            name: name,
            amount: conversion.convertedAmount,
            kind: kind,
            transactionDate: transactionDate,
            originalAmount: conversion.originalAmount,
            originalCurrency: conversion.originalCurrency,
            targetCurrency: conversion.targetCurrency,
            exchangeRate: conversion.exchangeRate,
            tagIds: tagIds
        )
    }

    /// `update` with the account and counterpart a free movement states (PUL-378, PUL-396).
    static func linking(
        _ update: TransactionUpdate,
        editing transaction: Transaction,
        accountId: String?,
        assetId: String?,
        netWorthEnabled: Bool
    ) -> TransactionUpdate {
        var update = update
        update.accountId = AccountLink.onUpdate(
            lineId: transaction.budgetLineId, initial: transaction.accountId, account: accountId
        )
        update.assetId = AccountLink.onUpdateAsset(
            lineId: transaction.budgetLineId,
            sourceSavingsGoalId: transaction.sourceSavingsGoalId,
            from: (kind: transaction.kind, assetId: transaction.assetId),
            to: (kind: update.kind ?? transaction.kind, assetId: assetId),
            flagEnabled: netWorthEnabled
        )
        return update
    }
}
