import Foundation
@testable import Pulpe
import Testing

/// « settembre – dicembre » opens a title and follows « Pianifica »: « Da settembre a dicembre »
/// only did the first.
struct MonthRangeWordingTests {
    @Test func italianRange_readsTheSameInATitleAndAfterAVerb() {
        let italian = AppLocale.uiLocale(for: .it)
        let year = "2026"
        #expect(AppLocale.string("\("settembre") à \("dicembre")", locale: italian) == "settembre – dicembre")
        #expect(AppLocale.string("\("Settembre") à \("dicembre") \(year)", locale: italian)
            == "Settembre – dicembre 2026")
    }
}
