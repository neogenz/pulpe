import Foundation
@testable import Pulpe
import Testing

/// Two taps on the budget page whose answers come back out of order. This page does not
/// reload after a failed check, so what the rollback leaves is what stays shown.
@MainActor
struct BudgetDetailsToggleOrderTests {
    @Test("a failed check puts back its own prévision, not one pointed after it")
    func toggleBudgetLine_earlierTapFails_keepsTheLaterCheck() async throws {
        let budgetId = UUID().uuidString
        let first = TestDataFactory.createBudgetLine(id: "rent", budgetId: budgetId)
        let second = TestDataFactory.createBudgetLine(id: "food", budgetId: budgetId)
        let answers = HeldAnswers()
        let service = MockBudgetLineService()
        service.toggleGate = { try await answers.hold($0) }
        let coord = BudgetDetailsCoordinator(budgetId: budgetId, budgetLineService: service)
        await coord.dispatch(.addBudgetLine(first))
        await coord.dispatch(.addBudgetLine(second))

        let tapFirst = Task { await coord.toggleBudgetLine(first) }
        let tapSecond = Task { await coord.toggleBudgetLine(second) }
        await waitForCondition { answers.isHolding("rent", "food") }
        try #require(answers.isHolding("rent", "food"))
        answers.succeed("food")
        #expect(await tapSecond.value)
        answers.fail("rent")
        #expect(await !tapFirst.value)

        #expect(coord.dataStore.budgetLines.map(\.isChecked) == [false, true])
    }

    @Test("a failed check puts back its own mouvement, not one pointed after it")
    func toggleTransaction_earlierTapFails_keepsTheLaterCheck() async throws {
        let budgetId = UUID().uuidString
        let first = TestDataFactory.createTransaction(id: "coffee", budgetId: budgetId)
        let second = TestDataFactory.createTransaction(id: "train", budgetId: budgetId)
        let answers = HeldAnswers()
        let service = MockTransactionService()
        service.toggleGate = { try await answers.hold($0) }
        let coord = BudgetDetailsCoordinator(budgetId: budgetId, transactionService: service)
        await coord.dispatch(.addTransaction(first))
        await coord.dispatch(.addTransaction(second))

        let tapFirst = Task { await coord.dispatch(.toggleTransaction(first)) }
        let tapSecond = Task { await coord.dispatch(.toggleTransaction(second)) }
        await waitForCondition { answers.isHolding("coffee", "train") }
        try #require(answers.isHolding("coffee", "train"))
        answers.succeed("train")
        await tapSecond.value
        answers.fail("coffee")
        await tapFirst.value

        #expect(coord.dataStore.transactions.map(\.isChecked) == [false, true])
    }
}
