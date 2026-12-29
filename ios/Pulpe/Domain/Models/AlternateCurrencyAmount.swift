import Foundation

/// An amount that may have been typed in another currency than the one it is kept in.
protocol AlternateCurrencyAmount {
    var amount: Decimal { get }
    var originalAmount: Decimal? { get }
    var originalCurrency: SupportedCurrency? { get }
}

extension AlternateCurrencyAmount {
    /// Whether an edit form opens in the original currency, shown as a read-only picker.
    func isInAlternateCurrency(for userCurrency: SupportedCurrency) -> Bool {
        guard let originalCurrency else { return false }
        return originalCurrency != userCurrency
    }

    /// Amount to pre-fill in an edit form: `originalAmount` only in an alternate currency,
    /// otherwise the converted amount would confuse users.
    func editableAmount(for userCurrency: SupportedCurrency) -> Decimal {
        isInAlternateCurrency(for: userCurrency) ? originalAmount ?? amount : amount
    }
}

extension BudgetLine: AlternateCurrencyAmount {}
extension TemplateLine: AlternateCurrencyAmount {}
extension Transaction: AlternateCurrencyAmount {}
