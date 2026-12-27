import Foundation

/// Budget template that can be used to create monthly budgets
struct BudgetTemplate: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let description: String?
    let userId: String?
    let isDefault: Bool?
    let createdAt: Date
    let updatedAt: Date

    var isDefaultTemplate: Bool {
        isDefault ?? false
    }
}

/// Template line representing a planned item in a template
struct TemplateLine: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let templateId: String
    let name: String
    let amount: Decimal
    let kind: TransactionKind
    let recurrence: TransactionRecurrence
    let description: String
    let createdAt: Date
    let updatedAt: Date

    // Savings goal link (PUL-12) — the primary tagging surface lives on the template
    var savingsGoalId: String?
    var assetId: String?
    var accountId: String?
    var tagIds: [String]?

    // Currency conversion metadata
    var originalAmount: Decimal?
    var originalCurrency: SupportedCurrency?
    var targetCurrency: SupportedCurrency?
    var exchangeRate: Decimal?
}

/// The lines of a template whose account is separated from the budget (PUL-389). The server
/// keeps them out of the lines every template total reads.
struct SeparatedTemplateLines: Decodable, Equatable, Sendable, Identifiable {
    let accountId: String
    let accountName: String
    let lines: [TemplateLine]

    var id: String { accountId }
}

/// `GET /budget-templates/:id/lines`: the budget's lines in `data`, the others by account.
struct TemplateLinesResponse: Decodable, Sendable {
    let data: [TemplateLine]
    var separatedAccounts: [SeparatedTemplateLines] = []

    /// Every line the template writes, a separated account's too: the count its own page shows.
    var lineCount: Int { data.count + separatedAccounts.reduce(0) { $0 + $1.lines.count } }

    private enum CodingKeys: String, CodingKey { case data, separatedAccounts }
}

extension TemplateLinesResponse {
    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        data = try container.decode([TemplateLine].self, forKey: .data)
        separatedAccounts = try container.decodeIfPresent(
            [SeparatedTemplateLines].self, forKey: .separatedAccounts
        ) ?? []
    }
}

extension [BudgetTemplate] {
    /// The default template leads, the others keep the order the server gives.
    var defaultFirst: [BudgetTemplate] {
        filter(\.isDefaultTemplate) + filter { !$0.isDefaultTemplate }
    }
}

// MARK: - Create/Update DTOs

struct BudgetTemplateCreate: Encodable {
    let name: String
    var description: String?
    var isDefault = false
    var lines: [TemplateLineCreate] = []
}

struct TemplateLineCreate: Encodable {
    let name: String
    let amount: Decimal
    let kind: TransactionKind
    let recurrence: TransactionRecurrence
    var description = ""
    var savingsGoalId: String?
    var assetId: String?
    /// Tri-state (PUL-378), see `TransactionCreate.accountId`.
    var accountId: String??
    var originalAmount: Decimal?
    var originalCurrency: SupportedCurrency?
    var targetCurrency: SupportedCurrency?
    var exchangeRate: Decimal?
    var tagIds: [String]?
}

struct TemplateLineUpdate: Encodable {
    var name: String?
    var amount: Decimal?
    var kind: TransactionKind?
    var recurrence: TransactionRecurrence?
    var description: String?
    /// Tri-state savings-goal link — see `BudgetLineUpdate.savingsGoalId`.
    var savingsGoalId: String??
    var assetId: String??
    var accountId: String??
    var originalAmount: Decimal?
    var originalCurrency: SupportedCurrency?
    var targetCurrency: SupportedCurrency?
    var exchangeRate: Decimal?
    var tagIds: [String]?
}

// MARK: - Bulk Operations

struct TemplateLinesBulkOperations: Encodable {
    var create: [TemplateLineCreate] = []
    var update: [TemplateLineUpdateWithId] = []
    var delete: [String] = []
    var propagateToBudgets = false
}

/// One line of a bulk update: the body of the single-line update, with the id beside its fields.
struct TemplateLineUpdateWithId: Encodable {
    let id: String
    let update: TemplateLineUpdate

    private enum CodingKeys: CodingKey { case id }

    func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        try update.encode(to: encoder)
    }
}

// MARK: - Response Types

struct BudgetTemplateCreateResponse: Decodable {
    let data: TemplateCreateData
}

struct TemplateCreateData: Decodable {
    let template: BudgetTemplate
}

struct TemplateUsageResponse: Decodable {
    let data: TemplateUsageData
}

struct TemplateUsageData: Decodable {
    let budgetCount: Int
    let budgets: [TemplateUsageBudget]

    func propagationBudgetCount(payDayOfMonth: Int?, now: Date = Date()) -> Int {
        let current = BudgetPeriodCalculator.periodForDate(now, payDayOfMonth: payDayOfMonth)
        return budgets.filter {
            BudgetPeriodCalculator.comparePeriods(BudgetPeriod(month: $0.month, year: $0.year), current) >= 0
        }.count
    }
}

struct TemplateUsageBudget: Decodable {
    let month: Int
    let year: Int
}

// MARK: - Bulk Operations Response

struct TemplateLinesBulkOperationsResponse: Decodable, Sendable {
    let updated: [TemplateLine]
    let propagation: TemplateLinesPropagationSummary?
}

struct TemplateLinesPropagationSummary: Decodable, Sendable {
    let affectedBudgetsCount: Int
}

// MARK: - Onboarding Template Creation

struct BudgetTemplateCreateFromOnboarding: Encodable {
    var name = "Mois Standard"
    var description: String?
    var isDefault = true
    var monthlyIncome: Decimal?
    var housingCosts: Decimal?
    var healthInsurance: Decimal?
    var leasingCredit: Decimal?
    var phonePlan: Decimal?
    var transportCosts: Decimal?
    var customTransactions: [OnboardingTransaction] = []
}

struct OnboardingTransaction: Identifiable, Encodable, Sendable {
    var id = UUID()
    var amount: Decimal
    let type: TransactionKind
    let name: String
    var description: String?
    var expenseType: TransactionRecurrence = .fixed
    var isRecurring = true

    // Exclude `id` from JSON — the shared schema has no id field
    private enum CodingKeys: String, CodingKey {
        case amount, type, name, description, expenseType, isRecurring
    }
}
