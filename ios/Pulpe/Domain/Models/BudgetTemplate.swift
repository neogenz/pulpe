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
    let separatedAccounts: [SeparatedTemplateLines]

    init(data: [TemplateLine], separatedAccounts: [SeparatedTemplateLines] = []) {
        self.data = data
        self.separatedAccounts = separatedAccounts
    }

    /// Every line the template writes, a separated account's too: the count its own page shows.
    var lineCount: Int { data.count + separatedAccounts.reduce(0) { $0 + $1.lines.count } }

    private enum CodingKeys: String, CodingKey { case data, separatedAccounts }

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
    let description: String?
    let isDefault: Bool
    let lines: [TemplateLineCreate]

    init(
        name: String,
        description: String? = nil,
        isDefault: Bool = false,
        lines: [TemplateLineCreate] = []
    ) {
        self.name = name
        self.description = description
        self.isDefault = isDefault
        self.lines = lines
    }
}

struct BudgetTemplateUpdate: Encodable {
    var name: String?
    var description: String?
    var isDefault: Bool?
}

struct TemplateLineCreate: Encodable {
    let name: String
    let amount: Decimal
    let kind: TransactionKind
    let recurrence: TransactionRecurrence
    let description: String
    let savingsGoalId: String?
    let assetId: String?
    /// Tri-state (PUL-378), see `TransactionCreate.accountId`.
    let accountId: String??
    let originalAmount: Decimal?
    let originalCurrency: SupportedCurrency?
    let targetCurrency: SupportedCurrency?
    let exchangeRate: Decimal?
    let tagIds: [String]?

    init(
        name: String,
        amount: Decimal,
        kind: TransactionKind,
        recurrence: TransactionRecurrence,
        description: String = "",
        savingsGoalId: String? = nil,
        assetId: String? = nil,
        accountId: String?? = nil,
        originalAmount: Decimal? = nil,
        originalCurrency: SupportedCurrency? = nil,
        targetCurrency: SupportedCurrency? = nil,
        exchangeRate: Decimal? = nil,
        tagIds: [String]? = nil
    ) {
        self.name = name
        self.amount = amount
        self.kind = kind
        self.recurrence = recurrence
        self.description = description
        self.savingsGoalId = savingsGoalId
        self.assetId = assetId
        self.accountId = accountId
        self.originalAmount = originalAmount
        self.originalCurrency = originalCurrency
        self.targetCurrency = targetCurrency
        self.exchangeRate = exchangeRate
        self.tagIds = tagIds
    }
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
    var create: [TemplateLineCreate]
    var update: [TemplateLineUpdateWithId]
    var delete: [String]
    var propagateToBudgets: Bool

    init(
        create: [TemplateLineCreate] = [],
        update: [TemplateLineUpdateWithId] = [],
        delete: [String] = [],
        propagateToBudgets: Bool = false
    ) {
        self.create = create
        self.update = update
        self.delete = delete
        self.propagateToBudgets = propagateToBudgets
    }
}

struct TemplateLineUpdateWithId: Encodable {
    let id: String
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

// MARK: - Response Types

struct BudgetTemplateCreateResponse: Decodable {
    let success: Bool
    let data: TemplateCreateData
}

struct TemplateCreateData: Decodable {
    let template: BudgetTemplate
    let lines: [TemplateLine]
}

struct TemplateUsageResponse: Decodable {
    let success: Bool
    let data: TemplateUsageData
}

struct TemplateUsageData: Decodable {
    let isUsed: Bool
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
    let id: String
    let month: Int
    let year: Int
    let description: String
}

// MARK: - Bulk Operations Response

struct TemplateLinesBulkOperationsResponse: Decodable, Sendable {
    let created: [TemplateLine]
    let updated: [TemplateLine]
    let deleted: [String]
    let propagation: TemplateLinesPropagationSummary?
}

struct TemplateLinesPropagationSummary: Decodable, Sendable {
    let mode: PropagationMode
    let affectedBudgetIds: [String]
    let affectedBudgetsCount: Int
}

enum PropagationMode: String, Codable, Sendable {
    case templateOnly = "template-only"
    case propagate
}

// MARK: - Onboarding Template Creation

struct BudgetTemplateCreateFromOnboarding: Encodable {
    let name: String
    let description: String?
    let isDefault: Bool
    let monthlyIncome: Decimal?
    let housingCosts: Decimal?
    let healthInsurance: Decimal?
    let leasingCredit: Decimal?
    let phonePlan: Decimal?
    let transportCosts: Decimal?
    let customTransactions: [OnboardingTransaction]

    init(
        name: String = "Mois Standard",
        description: String? = nil,
        isDefault: Bool = true,
        monthlyIncome: Decimal? = nil,
        housingCosts: Decimal? = nil,
        healthInsurance: Decimal? = nil,
        leasingCredit: Decimal? = nil,
        phonePlan: Decimal? = nil,
        transportCosts: Decimal? = nil,
        customTransactions: [OnboardingTransaction] = []
    ) {
        self.name = name
        self.description = description
        self.isDefault = isDefault
        self.monthlyIncome = monthlyIncome
        self.housingCosts = housingCosts
        self.healthInsurance = healthInsurance
        self.leasingCredit = leasingCredit
        self.phonePlan = phonePlan
        self.transportCosts = transportCosts
        self.customTransactions = customTransactions
    }
}

struct OnboardingTransaction: Identifiable, Encodable, Sendable {
    let id: UUID
    var amount: Decimal
    let type: TransactionKind
    let name: String
    let description: String?
    let expenseType: TransactionRecurrence
    let isRecurring: Bool

    init(
        id: UUID = UUID(),
        amount: Decimal,
        type: TransactionKind,
        name: String,
        description: String? = nil,
        expenseType: TransactionRecurrence = .fixed,
        isRecurring: Bool = true
    ) {
        self.id = id
        self.amount = amount
        self.type = type
        self.name = name
        self.description = description
        self.expenseType = expenseType
        self.isRecurring = isRecurring
    }

    // Exclude `id` from JSON — the shared schema has no id field
    private enum CodingKeys: String, CodingKey {
        case amount, type, name, description, expenseType, isRecurring
    }
}
