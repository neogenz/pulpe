import Foundation
@testable import Pulpe
import Testing

struct ReconcileSeparatedQuestionTests {
    @Test("the question names the offered accounts with « ou »", arguments: [
        (["Épargne vacances"], "Tu gardes Épargne vacances sur un de ces comptes ?"),
        (["Épargne vacances", "Pilier 3a"], "Tu gardes Épargne vacances ou Pilier 3a sur un de ces comptes ?"),
        (["A", "B", "C"], "Tu gardes A, B ou C sur un de ces comptes ?"),
    ])
    func namesTheAccounts(names: [String], expected: String) {
        let question = ReconcileAccountsStepView.separatedQuestion(offering: names, locale: Locale(identifier: "fr"))
        #expect(question == expected)
    }
}
