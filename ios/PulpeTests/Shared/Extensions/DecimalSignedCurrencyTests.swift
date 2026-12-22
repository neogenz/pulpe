import Foundation
@testable import Pulpe
import Testing

@Suite("Decimal signed currency")
struct DecimalSignedCurrencyTests {
    @Test func signedInlineCurrency_signsByItsOwnValue() {
        #expect(Decimal(500).asSignedInlineCurrency(.chf).hasPrefix("+500"))
        #expect(Decimal(-500).asSignedInlineCurrency(.chf).hasPrefix("\u{2212}500"))
    }

    @Test func minusSignedCurrency_negativeTakesATrueMinus_positiveStaysUnsigned() {
        #expect(Decimal(-15000).asMinusSignedCurrency(.chf) == "\u{2212}15\u{2019}000 CHF")
        #expect(Decimal(5000).asMinusSignedCurrency(.chf) == "5\u{2019}000 CHF")
    }

    @Test func minusSignedInlineCurrency_negativeTakesATrueMinus_positiveStaysUnsigned() throws {
        let negative = try #require(Decimal(string: "-1832.48"))
        #expect(negative.asMinusSignedInlineCurrency(.chf) == "\u{2212}1\u{2019}832.48\u{00A0}CHF")
        #expect(Decimal(5000).asMinusSignedInlineCurrency(.chf) == "5\u{2019}000\u{00A0}CHF")
    }

    // MARK: - asSignedCurrency(for:) — kind-driven sign

    @Test func signedCurrencyForKind_chf_income_prependsPlusAndKeepsCode() {
        let formatted = Decimal(1234.56).asSignedCurrency(.chf, for: .income)

        #expect(formatted.hasPrefix("+"))
        #expect(formatted.hasSuffix("CHF"))
        #expect(containsSwissGroupingSeparator(formatted))
    }

    @Test func signedCurrencyForKind_chf_expense_prependsMinusAndKeepsCode() {
        let formatted = Decimal(1234.56).asSignedCurrency(.chf, for: .expense)

        #expect(formatted.hasPrefix("-"))
        #expect(formatted.hasSuffix("CHF"))
        #expect(containsSwissGroupingSeparator(formatted))
    }

    @Test func signedCurrencyForKind_chf_saving_prependsMinus() {
        let formatted = Decimal(1234.56).asSignedCurrency(.chf, for: .saving)

        #expect(formatted.hasPrefix("-"))
        #expect(formatted.hasSuffix("CHF"))
    }

    @Test func signedCurrencyForKind_zero_staysUnsigned() {
        let formatted = Decimal.zero.asSignedCurrency(.chf, for: .saving)

        #expect(formatted == Decimal.zero.asCurrency(.chf))
    }

    @Test func signedCurrencyForKind_eur_income_prependsPlusAndUsesEuroSign() {
        let formatted = Decimal(1234.56).asSignedCurrency(.eur, for: .income)

        #expect(formatted.hasPrefix("+"))
        #expect(formatted.hasSuffix("€"))
        #expect(!formatted.contains("EUR"))
        #expect(!containsSwissGroupingSeparator(formatted), "EUR amounts must not use Swiss apostrophe separators")
    }

    @Test func signedCurrencyForKind_eur_expense_prependsMinusAndPreservesFrenchLocale() {
        let formatted = Decimal(1234.56).asSignedCurrency(.eur, for: .expense)

        #expect(formatted.hasPrefix("-"))
        #expect(formatted.hasSuffix("€"))
        #expect(!formatted.contains("EUR"))
        #expect(!containsSwissGroupingSeparator(formatted))
    }

    @Test func signedCurrencyForKind_eur_saving_prependsMinusAndUsesEuroSign() {
        let formatted = Decimal(1234.56).asSignedCurrency(.eur, for: .saving)

        #expect(formatted.hasPrefix("-"))
        #expect(formatted.hasSuffix("€"))
    }

    // MARK: - asArithmeticSignedCurrency (CHF)

    @Test func arithmeticSignedCurrency_positiveCHF_prependsPlusAndKeepsCents() {
        let value: Decimal = 1234.56
        let formatted = value.asArithmeticSignedCurrency(.chf)

        #expect(formatted == "+1\u{2019}234.56 CHF")
    }

    @Test func arithmeticSignedCurrency_negativeCHF_prependsMinusAndKeepsCents() {
        let value: Decimal = -500.8
        let formatted = value.asArithmeticSignedCurrency(.chf)

        #expect(formatted == "-500.80 CHF")
    }

    @Test func arithmeticSignedCurrency_roundCHF_omitsDecimals() {
        #expect(Decimal(1200).asArithmeticSignedCurrency(.chf) == "+1\u{2019}200 CHF")
    }

    @Test func arithmeticSignedCurrency_zeroCHF_noSignPrefix() {
        let value: Decimal = 0
        let formatted = value.asArithmeticSignedCurrency(.chf)

        #expect(!formatted.hasPrefix("+"))
        #expect(!formatted.hasPrefix("-"))
        #expect(formatted.hasSuffix("CHF"))
    }

    // MARK: - asArithmeticSignedCurrency (EUR)

    @Test func arithmeticSignedCurrency_positiveEUR_prependsPlusAndUsesEuroSign() {
        let value: Decimal = 1234.56
        let formatted = value.asArithmeticSignedCurrency(.eur)

        #expect(formatted.hasPrefix("+"))
        #expect(formatted.hasSuffix("234,56 €"))
        #expect(!formatted.contains("EUR"))
        #expect(
            !containsSwissGroupingSeparator(formatted),
            "EUR amounts must not use Swiss apostrophe separators"
        )
    }

    @Test func arithmeticSignedCurrency_negativeEUR_prependsMinusAndUsesEuroSign() {
        let value: Decimal = -500.8
        let formatted = value.asArithmeticSignedCurrency(.eur)

        #expect(formatted.hasPrefix("-"))
        #expect(formatted.hasSuffix("€"))
        #expect(!formatted.contains("EUR"))
        #expect(!containsSwissGroupingSeparator(formatted))
    }

    // MARK: - asCurrency

    @Test func currency_CHF_usesSwissApostrophe() {
        let formatted = Decimal(1234).asCurrency(.chf)

        #expect(formatted.hasSuffix("CHF"))
        #expect(containsSwissGroupingSeparator(formatted))
    }

    @Test func currency_EUR_doesNotUseSwissApostrophe() {
        let formatted = Decimal(1234).asCurrency(.eur)

        #expect(!containsSwissGroupingSeparator(formatted))
        #expect(formatted.hasSuffix("€"))
    }

    // MARK: - asAmount(for:)

    @Test func amount_CHF_usesSwissApostrophe() {
        let formatted = Decimal(1234).asAmount(for: .chf)

        #expect(containsSwissGroupingSeparator(formatted))
    }

    @Test func amount_EUR_doesNotUseSwissApostrophe() {
        let formatted = Decimal(1234.56).asAmount(for: .eur)

        #expect(!containsSwissGroupingSeparator(formatted))
    }

    // MARK: - asSignedAmount(for:in:)

    @Test func signedAmount_positiveEUR_doesNotUseSwissApostrophe() {
        let formatted = Decimal(1234.56).asSignedAmount(for: .income, in: .eur)

        #expect(formatted.hasPrefix("+"))
        #expect(!containsSwissGroupingSeparator(formatted))
    }

    @Test func signedAmount_negativeCHF_usesSwissApostrophe() {
        let formatted = Decimal(1234.56).asSignedAmount(for: .expense, in: .chf)

        #expect(formatted.hasPrefix("-"))
        #expect(containsSwissGroupingSeparator(formatted))
    }
}
