import Foundation
@testable import Pulpe
import Testing

struct SavingsGoalDeletionSeparatedTests {
    private func decode(_ extra: String) throws -> SavingsGoalDeletionBudgetLine {
        let json = """
        {"lineId":"l1","name":"Épargne","amount":100,"recurrence":"fixed","checkedAt":null,\
        "updatedAt":"2026-12-01T00:00:00Z","transactions":[]\(extra)}
        """
        return try JSONDecoder().decode(SavingsGoalDeletionBudgetLine.self, from: Data(json.utf8))
    }

    @Test("a line the server tags separated is read as such; an untagged one is not")
    func decodesTheSeparatedTag() throws {
        #expect(try decode(",\"separated\":true").separated == true)
        #expect(try decode("").separated != true)
    }
}
