import Foundation

/// The format of an amount field once the keyboard closes: cents only when there are some, and
/// then both of them (« 300 », « 300.10 », never « 300.1 »), like `asAmount(for:)` writes it.
struct TypedAmountFormatStyle: ParseableFormatStyle {
    var parseStrategy: Decimal.ParseStrategy<Decimal.FormatStyle> {
        Decimal.FormatStyle.number.parseStrategy
    }

    func format(_ value: Decimal) -> String {
        let hasCents = value.rounded(2) != value.rounded(0)
        return value.formatted(.number.precision(.fractionLength(hasCents ? 2 : 0)))
    }
}

extension FormatStyle where Self == TypedAmountFormatStyle {
    static var typedAmount: TypedAmountFormatStyle { TypedAmountFormatStyle() }
}
