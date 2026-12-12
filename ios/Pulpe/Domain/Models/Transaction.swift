import Foundation

/// Transaction representing an actual financial operation
struct Transaction: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let budgetId: String
    var budgetLineId: String?
    let name: String
    let amount: Decimal
    let kind: TransactionKind
    let transactionDate: Date
    let category: String?
    let checkedAt: Date?
    let createdAt: Date
    let updatedAt: Date

    var tagIds: [String]?

    // Currency conversion metadata
    var originalAmount: Decimal?
    var originalCurrency: SupportedCurrency?
    var targetCurrency: SupportedCurrency?
    var exchangeRate: Decimal?

    /// Savings-goal origin (PUL-329). Both stay optional so a response served
    /// before the feature is deployed still decodes. The name is a snapshot: it
    /// survives the goal, and outlives the id when the goal is deleted.
    var sourceSavingsGoalId: String?
    var sourceSavingsGoalName: String?

    /// Net-worth element this movement moves (PUL-378). Absent in payloads served before the
    /// feature, and for a movement allocated to a prévision, which follows its prévision's.
    var accountId: String?

    /// Counterpart net-worth account of a free movement (« Versée sur », « Dette remboursée »,
    /// « Tiré de », PUL-396). Absent in payloads served before the feature, and always `nil`
    /// for a movement allocated to a prévision.
    var assetId: String?

    // MARK: - Computed Properties

    var isChecked: Bool {
        checkedAt != nil
    }

    /// The savings goal this income was drawn from, active or broken (PUL-329),
    /// or `nil` when the money came from anywhere else.
    var savingsGoalSource: SavingsGoalSource? {
        SavingsGoalSource(goalId: sourceSavingsGoalId, name: sourceSavingsGoalName)
    }

    var isAllocated: Bool {
        budgetLineId != nil
    }

    var isFree: Bool {
        budgetLineId == nil
    }

    /// Returns a copy with toggled check status
    func toggled() -> Transaction {
        Transaction(
            id: id,
            budgetId: budgetId,
            budgetLineId: budgetLineId,
            name: name,
            amount: amount,
            kind: kind,
            transactionDate: transactionDate,
            category: category,
            checkedAt: isChecked ? nil : Date(),
            createdAt: createdAt,
            updatedAt: Date(),
            tagIds: tagIds,
            originalAmount: originalAmount,
            originalCurrency: originalCurrency,
            targetCurrency: targetCurrency,
            exchangeRate: exchangeRate,
            sourceSavingsGoalId: sourceSavingsGoalId,
            sourceSavingsGoalName: sourceSavingsGoalName,
            accountId: accountId,
            assetId: assetId
        )
    }
}

// MARK: - Create/Update DTOs

/// `GET /transactions/exists` — mirrors `transactionExistsResponseSchema`.
struct TransactionExistsResponse: Decodable, Sendable {
    let hasTransaction: Bool
}

struct TransactionCreate: Encodable {
    let budgetId: String
    let budgetLineId: String?
    let name: String
    let amount: Decimal
    let kind: TransactionKind
    let transactionDate: Date?
    let category: String?
    let checkedAt: Date?
    let originalAmount: Decimal?
    let originalCurrency: SupportedCurrency?
    let targetCurrency: SupportedCurrency?
    let exchangeRate: Decimal?
    let tagIds: [String]?
    /// Only ever set at creation (PUL-329). The origin is immutable afterwards,
    /// so `TransactionUpdate` deliberately has no counterpart.
    let sourceSavingsGoalId: String?
    /// Tri-state (PUL-378): `.none` omits the key (the server applies the default account),
    /// `.some(nil)` sends `null` (« Aucun »), `.some(id)` sets it.
    let accountId: String??
    /// Counterpart net-worth account of a free movement (PUL-396).
    let assetId: String?

    init(
        budgetId: String,
        name: String,
        amount: Decimal,
        kind: TransactionKind,
        budgetLineId: String? = nil,
        transactionDate: Date? = nil,
        category: String? = nil,
        checkedAt: Date? = nil,
        originalAmount: Decimal? = nil,
        originalCurrency: SupportedCurrency? = nil,
        targetCurrency: SupportedCurrency? = nil,
        exchangeRate: Decimal? = nil,
        tagIds: [String]? = nil,
        sourceSavingsGoalId: String? = nil,
        accountId: String?? = nil,
        assetId: String? = nil
    ) {
        self.budgetId = budgetId
        self.budgetLineId = budgetLineId
        self.name = name
        self.amount = amount
        self.kind = kind
        self.transactionDate = transactionDate
        self.category = category
        self.checkedAt = checkedAt
        self.originalAmount = originalAmount
        self.originalCurrency = originalCurrency
        self.targetCurrency = targetCurrency
        self.exchangeRate = exchangeRate
        self.tagIds = tagIds
        self.sourceSavingsGoalId = sourceSavingsGoalId
        self.accountId = accountId
        self.assetId = assetId
    }
}

struct TransactionUpdate: Encodable {
    var name: String?
    var amount: Decimal?
    var kind: TransactionKind?
    var transactionDate: Date?
    var category: String?
    var originalAmount: Decimal?
    var originalCurrency: SupportedCurrency?
    var targetCurrency: SupportedCurrency?
    var exchangeRate: Decimal?
    var tagIds: [String]?
    /// Tri-state net-worth account, same contract as `BudgetLineUpdate.assetId`.
    var accountId: String??
    /// Tri-state counterpart account on a free movement (PUL-396).
    var assetId: String??
}
