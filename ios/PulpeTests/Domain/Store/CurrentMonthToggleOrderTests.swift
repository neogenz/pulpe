import Foundation
@testable import Pulpe
import Testing

/// Two taps whose answers come back out of order, with the network gone by the time the
/// first one fails: the reload that would repair the screen fails too, so the store alone
/// decides what stays shown.
@MainActor
struct CurrentMonthToggleOrderTests {
    @Test("a failed check puts back its own prévision, not one pointed after it")
    func toggleBudgetLine_earlierTapFailsOffline_keepsTheLaterCheck() async throws {
        let first = TestDataFactory.createBudgetLine(id: "rent")
        let second = TestDataFactory.createBudgetLine(id: "food")
        let answers = HeldAnswers()
        let service = MockBudgetLineService()
        service.toggleGate = { try await answers.hold($0) }
        let store = Self.offlineStore(lines: [first, second], lineService: service)

        let tapFirst = Task { await store.toggleBudgetLine(first) }
        let tapSecond = Task { await store.toggleBudgetLine(second) }
        await waitForCondition { answers.isHolding("rent", "food") }
        try #require(answers.isHolding("rent", "food"))
        answers.succeed("food")
        #expect(await tapSecond.value)
        answers.fail("rent")
        #expect(await !tapFirst.value)

        #expect(store.error != nil, "the repairing reload has to fail for this order to matter")
        #expect(store.budgetLines.map(\.isChecked) == [false, true])
    }

    @Test("a failed check puts back its own mouvement, not one pointed after it")
    func toggleTransaction_earlierTapFailsOffline_keepsTheLaterCheck() async throws {
        let first = TestDataFactory.createTransaction(id: "coffee")
        let second = TestDataFactory.createTransaction(id: "train")
        let answers = HeldAnswers()
        let service = MockTransactionService()
        service.toggleGate = { try await answers.hold($0) }
        let store = Self.offlineStore(transactions: [first, second], transactionService: service)

        let tapFirst = Task { await store.toggleTransaction(first) }
        let tapSecond = Task { await store.toggleTransaction(second) }
        await waitForCondition { answers.isHolding("coffee", "train") }
        try #require(answers.isHolding("coffee", "train"))
        answers.succeed("train")
        #expect(await tapSecond.value)
        answers.fail("coffee")
        #expect(await !tapFirst.value)

        #expect(store.transactions.map(\.isChecked) == [false, true])
    }

    @Test("a failed delete brings its prévision back in place without undoing a check made meanwhile")
    func deleteBudgetLine_failsAfterACheck_restoresOnlyTheDeletedLine() async throws {
        let deleted = TestDataFactory.createBudgetLine(id: "gym")
        let pointed = TestDataFactory.createBudgetLine(id: "food")
        let answers = HeldAnswers()
        let service = MockBudgetLineService()
        service.deleteGate = { try await answers.hold($0) }
        let store = Self.offlineStore(lines: [deleted, pointed], lineService: service)

        let delete = Task { await store.deleteBudgetLine(deleted) }
        await waitForCondition { answers.isHolding("gym") }
        try #require(answers.isHolding("gym"))
        #expect(await store.toggleBudgetLine(pointed))
        answers.fail("gym")
        await delete.value

        #expect(store.budgetLines.map(\.id) == ["gym", "food"])
        #expect(store.budgetLines.map(\.isChecked) == [false, true])
    }

    private static func offlineStore(
        lines: [BudgetLine] = [], transactions: [Transaction] = [],
        lineService: MockBudgetLineService = MockBudgetLineService(),
        transactionService: MockTransactionService = MockTransactionService()
    ) -> CurrentMonthStore {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [OfflineURLProtocol.self]
        let apiClient = APIClient(
            session: URLSession(configuration: config), baseURL: URL(filePath: "/"),
            authTokenProvider: { "token" }, clientKeyProvider: { "key" }
        )
        let store = CurrentMonthStore(
            budgetService: BudgetService(apiClient: apiClient),
            budgetLineService: lineService, transactionService: transactionService
        )
        store.populateForTesting(budget: TestDataFactory.createBudget(), budgetLines: lines, transactions: transactions)
        return store
    }
}

private final class OfflineURLProtocol: URLProtocol, @unchecked Sendable {
    override static func canInit(with request: URLRequest) -> Bool { true }
    override static func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() { client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet)) }
    override func stopLoading() {}
}
