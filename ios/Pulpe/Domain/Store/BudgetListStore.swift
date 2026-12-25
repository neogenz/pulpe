import Foundation
import OSLog

@Observable @MainActor
final class BudgetListStore: StoreProtocol {
    // MARK: - State

    private(set) var budgets: [BudgetSparse] = []
    private(set) var isLoading = false
    private(set) var error: APIError?

    /// Returns true if the store has an error and no budget data to display
    var hasError: Bool {
        error != nil && budgets.isEmpty
    }

    /// Nothing to list yet, and not because there is nothing.
    var isAwaitingFirstLoad: Bool {
        !hasLoadedOnce && budgets.isEmpty && error == nil
    }

    // MARK: - Cache Metadata

    private(set) var hasLoadedOnce = false
    private(set) var invalidationGeneration = 0
    private var lastLoadTime: Date?

    /// Coalescing task to prevent concurrent API loads
    private var loadTask: Task<Void, Never>?
    /// Generation counter to safely nil loadTask after completion
    private var loadGeneration = 0
    /// Coalescing task to prevent concurrent widget syncs
    private var widgetSyncTask: Task<Void, Never>?

    // MARK: - Services

    private let budgetService: any BudgetServicing
    private let widgetSyncService: WidgetDataSyncService

    // MARK: - Initialization

    init(
        budgetService: any BudgetServicing = BudgetService.shared,
        widgetSyncService: WidgetDataSyncService = .shared,
        initialBudgets: [BudgetSparse] = []
    ) {
        self.budgetService = budgetService
        self.widgetSyncService = widgetSyncService
        self.budgets = initialBudgets
    }

    // MARK: - Smart Loading (StoreProtocol)

    func loadIfNeeded() async {
        if let loadTask {
            await loadTask.value
            return
        }

        // Skip if data is fresh
        if let lastLoad = lastLoadTime,
           Date().timeIntervalSince(lastLoad) < AppConfiguration.shortCacheValidity {
            return
        }
        await forceRefresh()
    }

    func forceRefresh() async {
        // Cancel any existing load task to avoid duplicate requests
        loadTask?.cancel()

        loadGeneration += 1
        let currentGeneration = loadGeneration

        let task = Task(name: "BudgetList.load") {
            guard loadGeneration == currentGeneration else { return }
            let showsSkeleton = budgets.isEmpty
            isLoading = true
            error = nil
            let loadStart = ContinuousClock.now
            defer { if loadGeneration == currentGeneration { isLoading = false } }

            do {
                let fields = "month,year,remaining,totalIncome,totalExpenses,totalSavings,rollover"
                let fetchedBudgets = try await budgetService.getBudgetsSparse(fields: fields, limit: nil, year: nil)

                // Check for cancellation before updating state
                try Task.checkCancellation()

                if showsSkeleton {
                    try await DesignTokens.Animation.ensureMinimumSkeletonTime(since: loadStart)
                }

                guard loadGeneration == currentGeneration else { return }
                budgets = fetchedBudgets
                lastLoadTime = Date()
                hasLoadedOnce = true

                // Sync widget data in background (non-blocking, deduplicated)
                widgetSyncTask?.cancel()
                widgetSyncTask = Task(name: "BudgetList.widgetSync", priority: .utility) { [widgetSyncService] in
                    await widgetSyncService.syncAll()
                }
            } catch where error.isCancellationOrURLCancellation {
                // Superseded by a newer load (a second screen asked while the first was in
                // flight): URLSession reports it as -999, not CancellationError, and the
                // error view would flash over the skeleton until the newer load lands.
            } catch let apiError as APIError {
                if loadGeneration == currentGeneration { self.error = apiError }
            } catch {
                if loadGeneration == currentGeneration { self.error = .networkError(error) }
            }
        }

        loadTask = task
        await task.value
        if loadGeneration == currentGeneration { loadTask = nil }
    }

    // MARK: - Computed Properties

    var availableYears: [Int] {
        Array(Set(budgets.compactMap(\.year))).sorted()
    }

    func budgets(forYear year: Int) -> [BudgetSparse] {
        budgets
            .filter { $0.year == year }
            .sorted { ($0.month ?? 0) < ($1.month ?? 0) }
    }

    /// Months that already have a budget: the month pickers refuse them.
    var existingPeriods: Set<BudgetPeriod> {
        Set(budgets.compactMap { budget in
            budget.month.flatMap { month in budget.year.map { BudgetPeriod(month: month, year: $0) } }
        })
    }

    /// The first month without a budget, from the one being lived: the pay day sets it apart from the calendar's.
    func nextAvailableMonth(on date: Date, payDayOfMonth: Int?) -> (month: Int, year: Int)? {
        let lived = BudgetPeriodCalculator.periodForDate(date, payDayOfMonth: payDayOfMonth)
        let first = BudgetPeriodCalculator.periodIndex(lived)
        let taken = existingPeriods
        return (first..<first + AppConfiguration.maxBudgetYearsAhead * 12).lazy
            .map(BudgetPeriodCalculator.periodFromIndex)
            .first { !taken.contains($0) }
            .map { ($0.month, $0.year) }
    }

    func reset() {
        loadTask?.cancel()
        loadTask = nil
        widgetSyncTask?.cancel()
        widgetSyncTask = nil
        loadGeneration += 1
        isLoading = false
        budgets = []
        hasLoadedOnce = false
        lastLoadTime = nil
        error = nil
    }

    // MARK: - Mutations

    func addBudget(_ budget: Budget) {
        budgets.append(BudgetSparse(from: budget))
        lastLoadTime = nil
    }

    /// Invalidates the cache so the next `loadIfNeeded()` will re-fetch.
    func invalidateCache() {
        loadTask?.cancel()
        loadTask = nil
        loadGeneration += 1
        isLoading = false
        invalidationGeneration += 1
        lastLoadTime = nil
    }
}
