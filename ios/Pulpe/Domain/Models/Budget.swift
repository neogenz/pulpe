import Foundation

/// Monthly budget instance created from a template
struct Budget: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let month: Int
    let year: Int
    let description: String
    let userId: String?
    let templateId: String
    let endingBalance: Decimal?
    let rollover: Decimal?
    let remaining: Decimal?
    let previousBudgetId: String?
    let createdAt: Date
    let updatedAt: Date

    // MARK: - Computed Properties

    var monthYear: String {
        formatted(with: Formatters.monthYear)
    }

    var shortMonthYear: String {
        formatted(with: Formatters.shortMonthYear)
    }

    private func formatted(with formatter: DateFormatter) -> String {
        var components = DateComponents()
        components.month = month
        components.year = year
        components.day = 1

        guard let date = Calendar.current.date(from: components) else {
            return "\(month)/\(year)"
        }
        return formatter.string(from: date).capitalized
    }

    var isCurrentMonth: Bool {
        let now = Date()
        let calendar = Calendar.current
        return month == calendar.component(.month, from: now) &&
               year == calendar.component(.year, from: now)
    }

    /// Payday-aware check: uses BudgetPeriodCalculator when payDay > 1
    func isCurrentPeriod(payDayOfMonth: Int?) -> Bool {
        let currentPeriod = BudgetPeriodCalculator.periodForDate(Date(), payDayOfMonth: payDayOfMonth)
        return month == currentPeriod.month && year == currentPeriod.year
    }
}

// MARK: - Create/Update DTOs

struct BudgetCreate: Encodable {
    let month: Int
    let year: Int
    let description: String
    let templateId: String
}

struct BudgetUpdate: Encodable {
    var description: String?
    var month: Int?
    var year: Int?
}

struct BudgetGenerate: Encodable, Sendable {
    let templateId: String
    let startMonth: Int
    let startYear: Int
    let count: Int
}

struct BudgetGenerateResponse: Decodable, Sendable {
    let budgets: [Budget]
    let skippedMonths: [BudgetGenerateSkippedPeriod]
}

struct BudgetGenerateSkippedPeriod: Decodable, Equatable, Sendable {
    let month: Int
    let year: Int
}

// MARK: - Response Types

struct BudgetDetailsResponse: Decodable {
    let success: Bool
    let data: BudgetDetails
}

/// The movements of one separated account for the month (PUL-389). They are kept out of
/// `budgetLines` and `transactions`, which every budget total reads.
struct SeparatedAccountMovements: Decodable, Equatable, Sendable, Identifiable {
    let accountId: String
    let accountName: String
    let budgetLines: [BudgetLine]
    let transactions: [Transaction]

    var id: String { accountId }
}

/// What is left to point on the separated accounts in one month before the compared one (PUL-388).
struct EarlierSeparatedMonth: Decodable, Equatable, Sendable {
    let budgetId: String
    let month: Int
    let year: Int
    let separatedAccounts: [SeparatedAccountMovements]
}

struct EarlierSeparatedMovementsResponse: Decodable {
    let data: [EarlierSeparatedMonth]
}

struct BudgetDetails: Decodable {
    let budget: Budget
    var transactions: [Transaction]
    var budgetLines: [BudgetLine]
    /// Sorted by account name. Absent on an older server: none.
    var separatedAccounts: [SeparatedAccountMovements] = []
    /// Absent on older backends and `null` until one month has closed: both mean no prior.
    var history: DriftHistory?
    var checkingDays: [String: Int]?
}

/// How this user's closed months usually drifted from their plan, computed server-side.
/// The home projection reads it as a credibility prior: `usualOutflowDrift` is the prior
/// mean (a rate of the planned outflows), `priorStrength` its weight in days, `driftMad`
/// the cap on what it may move the line. `driftProfile` is decoded for a later phase.
struct DriftHistory: Codable, Equatable, Sendable {
    let usualOutflowDrift: Decimal
    let closedMonths: Int
    let priorStrength: Int
    let driftMad: Decimal
    let driftProfile: [Decimal]
}

struct BudgetExportResponse: Decodable {
    let success: Bool
    let data: BudgetExportData
}

struct BudgetExportData: Decodable {
    let exportDate: String
    let totalBudgets: Int
    let budgets: [BudgetWithDetails]
}

struct BudgetWithDetails: Decodable {
    let id: String
    let month: Int
    let year: Int
    let description: String
    let templateId: String
    let endingBalance: Decimal?
    let rollover: Decimal
    let remaining: Decimal
    let previousBudgetId: String?
    let transactions: [Transaction]
    let budgetLines: [BudgetLine]
    var separatedAccounts: [SeparatedAccountMovements] = []
    let createdAt: Date
    let updatedAt: Date
}

extension BudgetDetails {
    private enum CodingKeys: String, CodingKey {
        case budget, transactions, budgetLines, separatedAccounts, history, checkingDays
    }

    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        budget = try container.decode(Budget.self, forKey: .budget)
        transactions = try container.decode([Transaction].self, forKey: .transactions)
        budgetLines = try container.decode([BudgetLine].self, forKey: .budgetLines)
        separatedAccounts = try container.decodeIfPresent(
            [SeparatedAccountMovements].self, forKey: .separatedAccounts
        ) ?? []
        history = try container.decodeIfPresent(DriftHistory.self, forKey: .history)
        checkingDays = try container.decodeIfPresent([String: Int].self, forKey: .checkingDays)
    }
}

extension BudgetWithDetails {
    private enum CodingKeys: String, CodingKey {
        case id, month, year, description, templateId, endingBalance, rollover, remaining
        case previousBudgetId, transactions, budgetLines, separatedAccounts, createdAt, updatedAt
    }

    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        month = try container.decode(Int.self, forKey: .month)
        year = try container.decode(Int.self, forKey: .year)
        description = try container.decode(String.self, forKey: .description)
        templateId = try container.decode(String.self, forKey: .templateId)
        endingBalance = try container.decodeIfPresent(Decimal.self, forKey: .endingBalance)
        rollover = try container.decode(Decimal.self, forKey: .rollover)
        remaining = try container.decode(Decimal.self, forKey: .remaining)
        previousBudgetId = try container.decodeIfPresent(String.self, forKey: .previousBudgetId)
        transactions = try container.decode([Transaction].self, forKey: .transactions)
        budgetLines = try container.decode([BudgetLine].self, forKey: .budgetLines)
        separatedAccounts = try container.decodeIfPresent(
            [SeparatedAccountMovements].self, forKey: .separatedAccounts
        ) ?? []
        createdAt = try container.decode(Date.self, forKey: .createdAt)
        updatedAt = try container.decode(Date.self, forKey: .updatedAt)
    }
}

// MARK: - Sparse Fieldsets (Dashboard optimized)

/// Sparse budget response with only requested aggregates
/// Used for dashboard and lists to avoid fetching full budget details
struct BudgetSparse: Decodable, Identifiable, Sendable, Hashable {
    let id: String
    let month: Int?
    let year: Int?
    let totalExpenses: Decimal?
    let totalSavings: Decimal?
    let totalIncome: Decimal?
    let remaining: Decimal?
    let rollover: Decimal?

    var emotionState: BudgetFormulas.EmotionState {
        BudgetFormulas.emotionState(
            remaining: remaining,
            totalIncome: totalIncome,
            totalExpenses: totalExpenses,
            rollover: rollover
        )
    }

    var isCurrentMonth: Bool {
        let now = Date()
        let calendar = Calendar.current
        return month == calendar.component(.month, from: now) &&
               year == calendar.component(.year, from: now)
    }

    /// Payday-aware check: uses BudgetPeriodCalculator when payDay > 1
    func isCurrentPeriod(payDayOfMonth: Int?) -> Bool {
        guard let month, let year else { return false }
        let currentPeriod = BudgetPeriodCalculator.periodForDate(Date(), payDayOfMonth: payDayOfMonth)
        return month == currentPeriod.month && year == currentPeriod.year
    }

    init(
        id: String,
        month: Int? = nil,
        year: Int? = nil,
        totalExpenses: Decimal? = nil,
        totalSavings: Decimal? = nil,
        totalIncome: Decimal? = nil,
        remaining: Decimal? = nil,
        rollover: Decimal? = nil
    ) {
        self.id = id
        self.month = month
        self.year = year
        self.totalExpenses = totalExpenses
        self.totalSavings = totalSavings
        self.totalIncome = totalIncome
        self.remaining = remaining
        self.rollover = rollover
    }

    init(from budget: Budget) {
        self.id = budget.id
        self.month = budget.month
        self.year = budget.year
        self.totalExpenses = nil
        self.totalSavings = nil
        self.totalIncome = nil
        self.remaining = budget.remaining ?? 0
        self.rollover = budget.rollover
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        month = try container.decodeIfPresent(Int.self, forKey: .month)
        year = try container.decodeIfPresent(Int.self, forKey: .year)
        totalExpenses = try container.decodeIfPresent(Decimal.self, forKey: .totalExpenses)
        totalSavings = try container.decodeIfPresent(Decimal.self, forKey: .totalSavings)
        totalIncome = try container.decodeIfPresent(Decimal.self, forKey: .totalIncome)
        remaining = try container.decodeIfPresent(Decimal.self, forKey: .remaining)
        rollover = try container.decodeIfPresent(Decimal.self, forKey: .rollover)
    }

    private enum CodingKeys: String, CodingKey {
        case id, month, year, totalExpenses, totalSavings, totalIncome, remaining, rollover
    }
}

struct BudgetSparseListResponse: Decodable {
    let success: Bool
    let data: [BudgetSparse]
}
