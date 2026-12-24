import Foundation

/// Read surface of `BudgetService` consumed by `BudgetDetailsCoordinator`'s
/// reload paths. Lets the coordinator be driven by a test double so the
/// reload-vs-optimistic-mutation race (PUL-257) can be asserted
/// deterministically (see `MockBudgetService`).
protocol BudgetServicing: Sendable {
    func getBudgetWithDetails(id: String) async throws -> BudgetDetails
    func getBudgetsSparse(fields: String, limit: Int?, year: Int?) async throws -> [BudgetSparse]
    func getDeletionImpact(id: String) async throws -> BudgetDeletionImpact
    func deleteBudget(id: String, confirmLinks: Bool) async throws
}

/// Service for budget-related API operations
actor BudgetService: BudgetServicing {
    static let shared = BudgetService()

    // MARK: - Constants

    /// Default fields for sparse dashboard queries (optimized payload)
    static let defaultSparseFields = "month,year,totalIncome,totalExpenses,totalSavings,rollover,remaining"

    private let apiClient: APIClient

    init(apiClient: APIClient = .shared) {
        self.apiClient = apiClient
    }

    // MARK: - CRUD Operations

    /// Get budget with all details (transactions and budget lines)
    func getBudgetWithDetails(id: String) async throws -> BudgetDetails {
        try await apiClient.request(.budgetDetails(id: id), method: .get)
    }

    /// What is left to point on the separated accounts before this budget's month (PUL-388).
    func fetchEarlierSeparatedMovements(budgetId: String) async throws -> [EarlierSeparatedMonth] {
        try await apiClient.request(.earlierSeparatedMovements(budgetId: budgetId), method: .get)
    }

    /// Create a new budget from a template
    func createBudget(_ data: BudgetCreate) async throws -> Budget {
        try await apiClient.request(.budgets, body: data, method: .post)
    }

    func generateBudgets(_ data: BudgetGenerate) async throws -> BudgetGenerateResponse {
        try await apiClient.request(.budgetsGenerate, body: data, method: .post)
    }

    /// What deleting a future month would remove, read-only.
    func getDeletionImpact(id: String) async throws -> BudgetDeletionImpact {
        try await apiClient.request(.budgetDeletionImpact(id: id), method: .get)
    }

    /// Delete a future month. The server refuses a linked month unless `confirmLinks` is true.
    func deleteBudget(id: String, confirmLinks: Bool) async throws {
        try await apiClient.requestVoid(.budgetDelete(id: id, confirmLinks: confirmLinks), method: .delete)
    }

    // MARK: - Queries

    /// The current period's budget, accounting for custom pay day: only its id, month and year.
    /// Without `fields`, the server would decrypt every movement of the account for this one row.
    func getCurrentMonthBudget(payDayOfMonth: Int? = nil) async throws -> BudgetSparse? {
        let period = BudgetPeriodCalculator.periodForDate(Date(), payDayOfMonth: payDayOfMonth)
        return try await getBudgetsSparse(fields: "month,year", year: period.year)
            .first { $0.month == period.month }
    }

    /// Export all budgets (heavy endpoint - use for full data export only)
    func exportAllBudgets() async throws -> BudgetExportData {
        try await apiClient.request(.budgetsExport, method: .get)
    }

    /// Get budgets with sparse fieldsets (optimized for dashboard)
    /// Returns only requested aggregates without transactions/budget lines
    func getBudgetsSparse(
        fields: String = BudgetService.defaultSparseFields,
        limit: Int? = nil,
        year: Int? = nil
    ) async throws -> [BudgetSparse] {
        try await apiClient.request(.budgetsSparse(fields: fields, limit: limit, year: year), method: .get)
    }
}
