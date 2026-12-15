import Foundation
@testable import Pulpe
import Testing

/// Regression tests for CHF currency formatting.
/// CHF must always appear AFTER the amount (Swiss French convention: "1'234.56 CHF").
struct DecimalCurrencyFormattingTests {
    // MARK: - asCHF — CHF suffix position

    @Test func asCHF_placesCHFAfterAmount() {
        let formatted = Decimal(1234.56).asCHF
        #expect(formatted.hasSuffix("CHF"), "Expected CHF after amount, got: \(formatted)")
    }

    @Test func asCHF_doesNotPrefixCHF() {
        let formatted = Decimal(500).asCHF
        #expect(!formatted.hasPrefix("CHF"), "CHF must not appear before amount, got: \(formatted)")
    }

    @Test func asCHF_formatsWithThousandsSeparator() {
        let formatted = Decimal(1234.56).asCHF
        let hasApostrophe = formatted.contains("1'234") || formatted.contains("1\u{2019}234")
        #expect(hasApostrophe, "Expected apostrophe thousands separator, got: \(formatted)")
    }

    @Test func asCHF_includesDecimals() {
        guard let value = Decimal(string: "99.50") else {
            Issue.record("Failed to create Decimal from valid string")
            return
        }
        let formatted = value.asCHF
        #expect(formatted.contains("99.50") || formatted.contains("99,50"), "Expected decimals, got: \(formatted)")
    }

    @Test func asCHF_negativeAmount() {
        let formatted = Decimal(-250).asCHF
        #expect(formatted.contains("-"), "Expected minus sign, got: \(formatted)")
        #expect(formatted.hasSuffix("CHF"), "Expected CHF after amount, got: \(formatted)")
    }

    @Test func asCHF_zero() {
        let formatted = Decimal.zero.asCHF
        #expect(formatted.hasSuffix("CHF"), "Expected CHF after amount, got: \(formatted)")
    }

    // MARK: - Optional asCHF

    @Test func optionalAsCHF_nilReturnsFallback() {
        let value: Decimal? = nil
        #expect(value.asCHF() == "-")
    }

    @Test func optionalAsCHF_valueFormatsCHFAfter() {
        let value: Decimal? = 100
        let formatted = value.asCHF()
        #expect(formatted.hasSuffix("CHF"), "Expected CHF after amount, got: \(formatted)")
    }

    // MARK: - asAmount(for:) — no currency code

    @Test func asAmount_doesNotContainCHF() {
        let formatted = Decimal(1234.56).asAmount(for: .chf)
        #expect(!formatted.contains("CHF"), "asAmount should not include currency, got: \(formatted)")
    }

    // MARK: - One adaptive policy (PUL-406): cents only when there are some, all or nothing

    @Test(arguments: [
        ("50", "50 CHF"),
        ("50.5", "50.50 CHF"),
        ("1960.5", "1\u{2019}960.50 CHF"),
        ("3675.02", "3\u{2019}675.02 CHF"),
        ("0.3", "0.30 CHF"),
        ("0", "0 CHF"),
        ("-500", "-500 CHF"),
        ("-1234.5", "-1\u{2019}234.50 CHF"),
        // Decided at the cent: a float residue reads as its cents, a sub-cent one as nothing.
        ("112.22999999999999", "112.23 CHF"),
        ("50.001", "50 CHF"),
        ("49.999", "50 CHF"),
    ])
    func asCurrency_chf_showsCentsOnlyWhenThereAreSome(value: String, expected: String) throws {
        let amount = try #require(Decimal(string: value))
        #expect(amount.asCurrency(.chf) == expected)
    }

    @Test func asCurrency_eur_keepsItsLocaleAndShowsCentsOnlyWhenThereAreSome() throws {
        #expect(Decimal(50).asCurrency(.eur) == "50 €")
        #expect(try #require(Decimal(string: "50.5")).asCurrency(.eur) == "50,50 €")

        let thousands = try #require(Decimal(string: "1234.5")).asCurrency(.eur)
        #expect(thousands.hasSuffix("234,50 €"), "Expected two decimals, got: \(thousands)")
        #expect(!containsSwissGroupingSeparator(thousands))
    }

    @Test func asAmount_isTheSamePolicyWithoutTheSymbol() throws {
        #expect(Decimal(1500).asAmount(for: .chf) == "1\u{2019}500")
        #expect(try #require(Decimal(string: "12.5")).asAmount(for: .chf) == "12.50")
    }

    @Test func signs_areDecidedAtTheCent() throws {
        let subCent = try #require(Decimal(string: "-0.001"))
        #expect(subCent.asMinusSignedCurrency(.chf) == "0 CHF")
        #expect(subCent.asSignedInlineCurrency(.chf) == "+0\u{00A0}CHF")
        #expect(subCent.asSignedCurrency(.chf, for: .expense) == "0 CHF")
        #expect(subCent.asArithmeticSignedCurrency(.chf) == "0 CHF")
        #expect(try #require(Decimal(string: "0.3")).asArithmeticSignedCurrency(.chf) == "+0.30 CHF")
    }

    // MARK: - asSignedAmount (no currency code)

    @Test func asSignedAmount_doesNotContainCHF() {
        let formatted = Decimal(500).asSignedAmount(for: .expense, in: .chf)
        #expect(!formatted.contains("CHF"), "asSignedAmount should not include currency, got: \(formatted)")
    }
}
