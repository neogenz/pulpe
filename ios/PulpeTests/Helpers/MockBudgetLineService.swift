import Foundation
@testable import Pulpe

/// Test double for `BudgetLineServicing`. Records delete calls so suites can
/// assert the deferred soft-delete commit actually reaches the server.
///
/// `@MainActor`-isolated (not an `actor`) on purpose: tests are `@MainActor`,
/// so call counts are readable synchronously and can be polled with
/// `waitForCondition` for deterministic assertions on the toast-driven commit.
@MainActor
final class MockBudgetLineService: BudgetLineServicing {
    private(set) var deleteBudgetLineCallCount = 0
    private(set) var deletedIds: [String] = []
    private(set) var postponeCallCount = 0
    private(set) var postponedIds: [String] = []
    var deleteError: Error?
    var postponeError: Error?
    var stubbedToggle: BudgetLine?
    /// Answers in turn before `stubbedToggle`, for a flow that toggles the same line twice.
    var stubbedToggles: [BudgetLine] = []
    var toggleError: Error?
    /// Holds each answer until the test releases it, to play taps settling out of order.
    var toggleGate: ((String) async throws -> Void)?
    var deleteGate: ((String) async throws -> Void)?
    private(set) var toggledIds: [String] = []

    // Spread (PUL-17) — stubbed responses + recorded inputs so occurrence/spread
    // suites can drive the VM and coordinator without hitting the network.
    var stubbedSpreadResponse: BudgetLineSpreadResponse?
    var stubbedSpreadOccurrences: [SpreadOccurrence] = []
    var spreadError: Error?
    private(set) var createdSpreads: [BudgetLineSpreadCreate] = []
    private(set) var requestedOccurrenceGroupIds: [String] = []
    private(set) var spreadFromLineCalls: [(id: String, periods: [SpreadFromExistingPeriod])] = []

    // Savings withdrawal (PUL-292) — stubbed response + recorded inputs.
    var stubbedWithdrawalResponse: SavingsWithdrawalResponse?
    var withdrawalError: Error?
    private(set) var createdWithdrawals: [SavingsWithdrawalCreate] = []
    var deleteWithdrawalError: Error?
    private(set) var deletedWithdrawals: [(groupId: String, scope: SavingsWithdrawalDeleteScope)] = []

    func deleteBudgetLine(id: String) async throws {
        deleteBudgetLineCallCount += 1
        deletedIds.append(id)
        try await deleteGate?(id)
        if let deleteError { throw deleteError }
    }

    func toggleCheck(id: String) async throws -> BudgetLine {
        try await toggleGate?(id)
        if let toggleError { throw toggleError }
        toggledIds.append(id)
        if !stubbedToggles.isEmpty { return stubbedToggles.removeFirst() }
        return stubbedToggle ?? TestDataFactory.createBudgetLine(id: id)
    }

    func postpone(id: String) async throws -> BudgetLine {
        postponeCallCount += 1
        postponedIds.append(id)
        if let postponeError { throw postponeError }
        return TestDataFactory.createBudgetLine(id: id)
    }

    func createSpread(_ data: BudgetLineSpreadCreate) async throws -> BudgetLineSpreadResponse {
        createdSpreads.append(data)
        if let spreadError { throw spreadError }
        return stubbedSpreadResponse ?? BudgetLineSpreadResponse(
            spreadGroupId: UUID(),
            lines: [],
            createdBudgets: [],
            skippedMonths: []
        )
    }

    func createSavingsWithdrawal(_ data: SavingsWithdrawalCreate) async throws -> SavingsWithdrawalResponse {
        createdWithdrawals.append(data)
        if let withdrawalError { throw withdrawalError }
        if let stubbedWithdrawalResponse { return stubbedWithdrawalResponse }
        let groupId = UUID()
        return SavingsWithdrawalResponse(
            groupId: groupId,
            incomeLine: TestDataFactory.createBudgetLine(id: "income", kind: .income),
            savingLine: TestDataFactory.createBudgetLine(id: "saving", kind: .saving),
            createdBudget: nil
        )
    }

    func deleteSavingsWithdrawal(groupId: String, scope: SavingsWithdrawalDeleteScope) async throws {
        deletedWithdrawals.append((groupId, scope))
        if let deleteWithdrawalError { throw deleteWithdrawalError }
    }

    func getSpreadOccurrences(spreadGroupId: String) async throws -> [SpreadOccurrence] {
        requestedOccurrenceGroupIds.append(spreadGroupId)
        if let spreadError { throw spreadError }
        return stubbedSpreadOccurrences
    }

    func spreadExistingBudgetLine(
        id: String,
        periods: [SpreadFromExistingPeriod]
    ) async throws -> BudgetLineSpreadResponse {
        spreadFromLineCalls.append((id: id, periods: periods))
        if let spreadError { throw spreadError }
        return stubbedSpreadResponse ?? BudgetLineSpreadResponse(
            spreadGroupId: UUID(),
            lines: [],
            createdBudgets: [],
            skippedMonths: []
        )
    }
}
