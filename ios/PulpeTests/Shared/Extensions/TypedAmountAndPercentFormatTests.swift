import Foundation
@testable import Pulpe
import Testing

@Suite("Typed amount and percentage formats")
struct TypedAmountAndPercentFormatTests {
    @Test("a typed amount with cents keeps both digits")
    func typedAmount_withCents_keepsTrailingZero() {
        let style = TypedAmountFormatStyle()
        let formatted = style.format(Decimal(string: "300.1") ?? 0)

        #expect(formatted == Decimal(string: "300.10")?.formatted(.number.precision(.fractionLength(2))))
    }

    @Test("a whole typed amount shows no decimals")
    func typedAmount_whole_hasNoDecimals() {
        let formatted = TypedAmountFormatStyle().format(300)

        #expect(formatted == Decimal(300).formatted(.number.precision(.fractionLength(0))))
    }

    @Test("a fraction of a cent shows no cents")
    func typedAmount_subCent_hasNoDecimals() throws {
        let subCent = try #require(Decimal(string: "12.004"))

        let formatted = TypedAmountFormatStyle().format(subCent)

        #expect(formatted == Decimal(12).formatted(.number.precision(.fractionLength(0))))
    }

    @Test("a typed amount reads back to the same value")
    func typedAmount_roundTrips() throws {
        let style = TypedAmountFormatStyle()
        let value = try #require(Decimal(string: "200.5"))

        #expect(try style.parseStrategy.parse(style.format(value)) == value)
    }

    /// The simulator runs in fr_CH, whose own pattern is « 42% »: the region must not leak in.
    @Test("a French app writes the percentage the French way, whatever the device region")
    func percentage_french_spacesTheSign() {
        let spaced = Decimal(42).asPercentage(language: .fr)
            .replacingOccurrences(of: "\u{00A0}", with: " ")
            .replacingOccurrences(of: "\u{202F}", with: " ")
        #expect(spaced == "42 %")
    }

    @Test("an English app keeps the English percentage")
    func percentage_english_noSpace() {
        #expect(Decimal(8).asPercentage(language: .en) == "8%")
    }
}
