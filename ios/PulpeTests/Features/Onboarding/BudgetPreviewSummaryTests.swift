@testable import Pulpe
import Testing

@MainActor
struct BudgetPreviewSummaryTests {
    @Test("two names are written in full, the summary starts at three", arguments: [
        ([], nil),
        (["3e pilier"], "3e pilier"),
        (["3e pilier", "Épargne"], "3e pilier, Épargne"),
        (["Loyer", "Internet", "Assurance"], "Loyer et 2 autres"),
    ] as [([String], String?)])
    func summary(names: [String], expected: String?) {
        #expect(BudgetPreviewStep.summary(of: names) == expected)
    }
}
