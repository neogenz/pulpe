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

    /// Get all budgets for the current user
    func getAllBudgets() async throws -> [Budget] {
        try await apiClient.request(.budgets, method: .get)
    }

    /// Get a specific budget by ID
    func getBudget(id: String) async throws -> Budget {
        try await apiClient.request(.budget(id: id), method: .get)
    }

    /// Get budget with all details (transactions and budget lines)
    func getBudgetWithDetails(id: String) async throws -> BudgetDetails {
        let response: BudgetDetailsResponse = try await apiClient.request(
            .budgetDetails(id: id),
            method: .get
        )
        return response.data
    }

    /// What is left to point on the separated accounts before this budget's month (PUL-388).
    func fetchEarlierSeparatedMovements(budgetId: String) async throws -> [EarlierSeparatedMonth] {
        let response: EarlierSeparatedMovementsResponse = try await apiClient.request(
            .earlierSeparatedMovements(budgetId: budgetId),
            method: .get
        )
        return response.data
    }

    /// Create a new budget from a template
    func createBudget(_ data: BudgetCreate) async throws -> Budget {
        try await apiClient.request(.budgets, body: data, method: .post)
    }

    func generateBudgets(_ data: BudgetGenerate) async throws -> BudgetGenerateResponse {
        try await apiClient.request(.budgetsGenerate, body: data, method: .post)
    }

    /// Update an existing budget
    func updateBudget(id: String, data: BudgetUpdate) async throws -> Budget {
        try await apiClient.request(.budget(id: id), body: data, method: .patch)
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

    /// Find budget for a specific month and year
    func getBudgetForMonth(month: Int, year: Int) async throws -> Budget? {
        let budgets = try await getAllBudgets()
        return budgets.first { $0.month == month && $0.year == year }
    }

    /// Get the current period's budget, accounting for custom pay day
    func getCurrentMonthBudget(payDayOfMonth: Int? = nil) async throws -> Budget? {
        let period = BudgetPeriodCalculator.periodForDate(Date(), payDayOfMonth: payDayOfMonth)
        return try await getBudgetForMonth(month: period.month, year: period.year)
    }

    /// Export all budgets (heavy endpoint - use for full data export only)
    func exportAllBudgets() async throws -> BudgetExportData {
        let response: BudgetExportResponse = try await apiClient.request(
            .budgetsExport,
            method: .get
        )
        return response.data
    }

    /// Get budgets with sparse fieldsets (optimized for dashboard)
    /// Returns only requested aggregates without transactions/budget lines
    func getBudgetsSparse(
        fields: String = BudgetService.defaultSparseFields,
        limit: Int? = nil,
        year: Int? = nil
    ) async throws -> [BudgetSparse] {
        let response: BudgetSparseListResponse = try await apiClient.request(
            .budgetsSparse(fields: fields, limit: limit, year: year),
            method: .get
        )
        return response.data
    }

    // MARK: - Helpers

    /// Get next available month for budget creation
    nonisolated func getNextAvailableMonth(existingBudgets: [Budget]) -> (month: Int, year: Int)? {
        let calendar = Calendar.current
        let now = Date()
        let maxYearsAhead = AppConfiguration.maxBudgetYearsAhead

        // Check up to maxYearsAhead * 12 months ahead
        for monthOffset in 0..<(maxYearsAhead * 12) {
            guard let date = calendar.date(byAdding: .month, value: monthOffset, to: now) else {
                continue
            }

            let month = calendar.component(.month, from: date)
            let year = calendar.component(.year, from: date)

            let exists = existingBudgets.contains { $0.month == month && $0.year == year }
            if !exists {
                return (month, year)
            }
        }

        return nil
    }
}
