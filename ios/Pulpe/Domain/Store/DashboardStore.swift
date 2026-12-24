import Foundation

/// The balance forecast of the coming months, from the light budget list (sparse fieldsets).
@Observable @MainActor
final class DashboardStore: StoreProtocol {
    // MARK: - State

    private(set) var sparseBudgets: [BudgetSparse] = []
    private(set) var isLoading = false
    private(set) var error: APIError?
    private(set) var payDayOfMonth: Int?

    /// Returns true if the store has an error and no data to display
    var hasError: Bool {
        error != nil && sparseBudgets.isEmpty
    }

    // MARK: - Cache Metadata

    private var lastLoadTime: Date?

    private var isCacheValid: Bool {
        guard let lastLoad = lastLoadTime else { return false }
        return Date().timeIntervalSince(lastLoad) < AppConfiguration.longCacheValidity
    }

    /// Coalescing task to prevent concurrent API loads
    private var loadTask: Task<Void, Never>?
    /// Generation counter to safely nil loadTask after completion
    private var loadGeneration = 0

    // MARK: - Services

    private let budgetService: any BudgetServicing

    // MARK: - Constants

    private static let maxHistoricalToFetch = 6
    /// Periods the forecast covers, the current one included.
    static let forecastHorizonMonths = 6

    // MARK: - Initialization

    init(budgetService: any BudgetServicing = BudgetService.shared, initialBudgets: [BudgetSparse] = []) {
        self.budgetService = budgetService
        self.sparseBudgets = initialBudgets
    }

    // MARK: - Smart Loading (StoreProtocol)

    /// Invalidates the cache so the next `loadIfNeeded()` will re-fetch.
    func invalidateCache() {
        loadTask?.cancel()
        loadTask = nil
        loadGeneration += 1
        lastLoadTime = nil
    }

    func loadIfNeeded() async {
        guard !isCacheValid else { return }
        await forceRefresh()
    }

    func setPayDay(_ payDay: Int?) {
        payDayOfMonth = payDay
    }

    func reset() {
        loadTask?.cancel()
        loadTask = nil
        loadGeneration = 0
        sparseBudgets = []
        lastLoadTime = nil
        error = nil
    }

    func forceRefresh() async {
        // Cancel any existing load task to avoid duplicate requests
        loadTask?.cancel()

        loadGeneration += 1
        let currentGeneration = loadGeneration

        let task = Task(name: "Dashboard.load") {
            isLoading = true
            error = nil
            defer { isLoading = false }

            do {
                let currentYear = Calendar.current.component(.year, from: Date())

                // Fetch current year (all months including future), recent history, and next
                // year for forecasts that cross into January, in parallel
                async let currentYearBudgets = budgetService.getBudgetsSparse(
                    fields: BudgetService.defaultSparseFields,
                    limit: nil,
                    year: currentYear
                )
                async let recentBudgets = budgetService.getBudgetsSparse(
                    fields: BudgetService.defaultSparseFields,
                    limit: Self.maxHistoricalToFetch,
                    year: currentYear - 1
                )
                async let nextYearBudgets = budgetService.getBudgetsSparse(
                    fields: BudgetService.defaultSparseFields,
                    limit: nil,
                    year: currentYear + 1
                )

                let (yearBudgets, pastBudgets) = try await (currentYearBudgets, recentBudgets)
                // Next year only extends the forecast: its failure must not fail the dashboard.
                let aheadBudgets = (try? await nextYearBudgets) ?? []

                // Check for cancellation before updating state
                try Task.checkCancellation()

                // Merge and deduplicate by id
                var seen = Set<String>()
                var merged: [BudgetSparse] = []
                for budget in pastBudgets + yearBudgets + aheadBudgets where seen.insert(budget.id).inserted {
                    merged.append(budget)
                }

                sparseBudgets = merged
                lastLoadTime = Date()
            } catch where error.isCancellationOrURLCancellation {
                // Superseded by a newer load: URLSession reports it as -999, not
                // CancellationError, and it must not surface as an error.
            } catch let apiError as APIError {
                self.error = apiError
            } catch {
                self.error = .networkError(error)
            }
        }

        loadTask = task
        await task.value
        if loadGeneration == currentGeneration { loadTask = nil }
    }

    // MARK: - Computed Properties

    /// Projected remaining balance over `forecastHorizonMonths` periods, `start` first,
    /// crossing into the next year when the horizon does. Uses the backend-computed
    /// `remaining` field (income + rollover - expenses) to match the "disponible" amounts
    /// shown in the budget list.
    func balanceForecasts(from start: BudgetPeriod) -> [MonthlyForecast] {
        let startIndex = BudgetPeriodCalculator.periodIndex(start)
        return (0..<Self.forecastHorizonMonths).compactMap { offset -> MonthlyForecast? in
            let period = BudgetPeriodCalculator.periodFromIndex(startIndex + offset)
            guard let budget = sparseBudgets.first(where: { $0.month == period.month && $0.year == period.year }),
                  let remaining = budget.remaining else {
                return nil
            }

            return MonthlyForecast(
                month: period.month,
                year: period.year,
                availableBalance: Double(truncating: remaining as NSDecimalNumber)
            )
        }
    }
}

// MARK: - Supporting Types

struct MonthlyForecast: Identifiable, Equatable {
    let month: Int
    let year: Int
    let availableBalance: Double

    var id: String { "\(year)-\(month)" }

    /// "novembre", as running text writes it in the interface language.
    var monthName: String { Formatters.monthNameInText(for: month) }

    var shortMonthName: String {
        var components = DateComponents()
        components.month = month
        components.year = year
        components.day = 1

        if let date = Calendar.current.date(from: components) {
            return Formatters.shortMonth.string(from: date).capitalized
        }
        return "\(month)"
    }
}

/// Where the forecast is heading, read from the sign of each month's balance: the turn
/// the sheet's headline names. A balance of exactly zero counts as positive.
enum ForecastOutlook: Equatable {
    /// Every month stays at or above zero; carries the last one.
    case staysPositive(through: MonthlyForecast)
    /// Starts at or above zero, then a month dips below; carries that month.
    case tightens(in: MonthlyForecast)
    /// Starts below zero, then a month climbs back; carries that month.
    case recovers(in: MonthlyForecast)
    /// Every month stays below zero; carries the last one.
    case staysNegative(through: MonthlyForecast)

    init?(_ forecasts: [MonthlyForecast]) {
        guard let first = forecasts.first, let last = forecasts.last else { return nil }
        if first.availableBalance >= 0 {
            let dip = forecasts.first { $0.availableBalance < 0 }
            self = dip.map(Self.tightens(in:)) ?? .staysPositive(through: last)
        } else {
            let climb = forecasts.first { $0.availableBalance >= 0 }
            self = climb.map(Self.recovers(in:)) ?? .staysNegative(through: last)
        }
    }
}
