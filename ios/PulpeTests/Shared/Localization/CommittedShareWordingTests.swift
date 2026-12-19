import Foundation
@testable import Pulpe
import Testing

/// The month's « 42 % engagé » and the Budgets card's say the same share: one word per language,
/// and the sign written the way the language writes it (« 42 % » in French and German, « 42% »
/// in English and Italian).
struct CommittedShareWordingTests {
    private static func committed(_ language: String, bold: Bool) -> String {
        let path = Bundle.main.path(forResource: language, ofType: "lproj")
        let bundle = path.flatMap(Bundle.init(path:)) ?? .main
        let key = bold ? "**%lld %%** engagé" : "%lld %% engagé"
        return String(format: bundle.localizedString(forKey: key, value: nil, table: nil), 42)
            .replacingOccurrences(of: "**", with: "")
    }

    @Test(arguments: ["en", "de", "it"])
    func committedShare_monthAndBudgetsCard_readTheSame(language: String) {
        #expect(Self.committed(language, bold: true) == Self.committed(language, bold: false))
    }
}
