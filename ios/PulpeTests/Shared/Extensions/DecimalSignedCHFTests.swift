import Foundation
@testable import Pulpe
import Testing

@Suite("Decimal asSignedCHF")
struct DecimalSignedCHFTests {
    @Test func positive_prependsPlusAndKeepsItsCents() {
        let value: Decimal = 1234.56
        #expect(value.asSignedCHF == "+1\u{2019}234.56 CHF")
    }

    @Test func negative_prependsMinusAndKeepsItsCents() {
        let value: Decimal = -500.8
        #expect(value.asSignedCHF == "-500.80 CHF")
    }

    @Test func zero_noSign() {
        let value: Decimal = 0
        #expect(value.asSignedCHF == "0 CHF")
    }

    @Test func wholePositive_omitsDecimals() {
        let value: Decimal = 100
        #expect(value.asSignedCHF == "+100 CHF")
    }

    @Test func fractional_isNeverRoundedToTheFranc() {
        let value: Decimal = 1309.02
        #expect(value.asCHF == "1\u{2019}309.02 CHF")
    }
}
