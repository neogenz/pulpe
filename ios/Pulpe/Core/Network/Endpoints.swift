import Foundation

/// API endpoints enumeration
/// Note: Auth (login/signup) is handled directly by Supabase SDK, not backend
enum Endpoint {
    // MARK: - User

    case deleteAccount

    // MARK: - User Settings

    case userSettings
    case updateUserSettings

    // MARK: - Tags

    case tags

    // MARK: - Budgets

    case budgets
    case budgetsGenerate
    case budgetDetails(id: String)
    case earlierSeparatedMovements(budgetId: String)
    case budgetDelete(id: String, confirmLinks: Bool)
    case budgetDeletionImpact(id: String)
    case budgetsExport
    case budgetsSparse(fields: String, limit: Int?, year: Int?)

    // MARK: - Budget Lines

    case budgetLinesCreate
    case budgetLinesSpread
    case budgetLinesSavingsWithdrawal
    case budgetLinesSavingsWithdrawalDelete(groupId: String, scope: String)
    case budgetLinesSpreadOccurrences(spreadGroupId: String)
    case budgetLineSpreadFromLine(id: String)
    case budgetLine(id: String)
    case budgetLineToggle(id: String)
    case budgetLinePostpone(id: String)

    // MARK: - Transactions

    case transactionsCreate
    case transactionsExists
    case transaction(id: String)
    case transactionToggle(id: String)
    case transactionPostpone(id: String)
    case transactionSpreadFromTxn(id: String)

    // MARK: - Templates

    case templates
    case template(id: String)
    case templateUsage(id: String)
    case templateFromOnboarding

    // MARK: - Template Lines

    case templateLines(templateId: String)
    case templateLine(templateId: String, lineId: String)
    case templateLinesBulk(templateId: String)

    // MARK: - Savings Goals

    case savingsGoals
    case savingsGoal(id: String)
    case savingsGoalProgress(id: String)
    case savingsGoalPlanApply(id: String)
    case savingsGoalFutureLines(id: String, targetDate: String?)
    case savingsGoalGenerationStop(id: String)
    case savingsGoalDeletionImpact(id: String)
    case savingsGoalDeletion(id: String)
    case savingsGoalWithdrawalOptions
    case savingsGoalWithdrawals(id: String)

    // MARK: - Net Worth

    case assets
    case asset(id: String)
    case assetHistory(id: String, cursor: String?)
    case assetBudgetImpact(id: String, separatedFromBudget: Bool)
    case assetSnapshots
    case assetTransfers
    case assetTransfer(id: String)
    case assetCategories
    case assetCategory(id: String)

    // MARK: - Currency

    case currencyRate(base: SupportedCurrency, target: SupportedCurrency)

    // MARK: - What's New

    case whatsNewIos(currentVersion: String, lastSeenVersion: String, locale: SupportedLocale)

    // MARK: - Feedback

    case feedback
    case feedbackStatus

    // MARK: - Suggestion

    case suggestion

    // MARK: - Encryption

    case encryptionVaultStatus
    case encryptionSalt
    case encryptionValidateKey
    case encryptionSetupRecovery
    case encryptionRegenerateRecovery
    case encryptionRecover
    case encryptionVerifyRecoveryKey
    case encryptionChangePin

    // MARK: - Agent connections (MCP)

    case mcpConnections
    case mcpConnection(id: String)
    case mcpConnectionActivity(id: String, limit: Int)

    // MARK: - Path

    var path: String {
        switch self {
        // User
        case .deleteAccount: return "/users/account"

        // User Settings
        case .userSettings: return "/users/settings"
        case .updateUserSettings: return "/users/settings"

        // Tags
        case .tags: return "/tags"

        // Budgets
        case .budgets: return "/budgets"
        case .budgetsGenerate: return "/budgets/generate"
        case .budgetDetails(let id): return "/budgets/\(id)/details"
        case .earlierSeparatedMovements(let id): return "/budgets/\(id)/earlier-separated-movements"
        case .budgetDelete(let id, _): return "/budgets/\(id)"
        case .budgetDeletionImpact(let id): return "/budgets/\(id)/deletion-impact"
        case .budgetsExport: return "/budgets/export"
        case .budgetsSparse: return "/budgets"

        // Budget Lines
        case .budgetLinesCreate: return "/budget-lines"
        case .budgetLinesSpread: return "/budget-lines/spread"
        case .budgetLinesSavingsWithdrawal: return "/budget-lines/savings-withdrawal"
        case .budgetLinesSavingsWithdrawalDelete(let groupId, _): return "/budget-lines/savings-withdrawal/\(groupId)"
        case .budgetLinesSpreadOccurrences(let id): return "/budget-lines/spread/\(id)"
        case .budgetLineSpreadFromLine(let id): return "/budget-lines/\(id)/spread"
        case .budgetLine(let id): return "/budget-lines/\(id)"
        case .budgetLineToggle(let id): return "/budget-lines/\(id)/toggle-check"
        case .budgetLinePostpone(let id): return "/budget-lines/\(id)/postpone"

        // Transactions
        case .transactionsCreate: return "/transactions"
        case .transactionsExists: return "/transactions/exists"
        case .transaction(let id): return "/transactions/\(id)"
        case .transactionToggle(let id): return "/transactions/\(id)/toggle-check"
        case .transactionPostpone(let id): return "/transactions/\(id)/postpone"
        case .transactionSpreadFromTxn(let id): return "/transactions/\(id)/spread"

        // Templates
        case .templates: return "/budget-templates"
        case .template(let id): return "/budget-templates/\(id)"
        case .templateUsage(let id): return "/budget-templates/\(id)/usage"
        case .templateFromOnboarding: return "/budget-templates/from-onboarding"

        // Template Lines
        case .templateLines(let templateId): return "/budget-templates/\(templateId)/lines"
        case .templateLine(let templateId, let lineId): return "/budget-templates/\(templateId)/lines/\(lineId)"
        case .templateLinesBulk(let templateId): return "/budget-templates/\(templateId)/lines/bulk-operations"

        // Savings Goals
        case .savingsGoals: return "/savings-goals"
        case .savingsGoal(let id): return "/savings-goals/\(id)"
        case .savingsGoalProgress(let id): return "/savings-goals/\(id)/progress"
        case .savingsGoalPlanApply(let id): return "/savings-goals/\(id)/plan"
        case .savingsGoalFutureLines(let id, _): return "/savings-goals/\(id)/future-lines"
        case .savingsGoalGenerationStop(let id): return "/savings-goals/\(id)/generation-stop"
        case .savingsGoalDeletionImpact(let id): return "/savings-goals/\(id)/deletion-impact"
        case .savingsGoalDeletion(let id): return "/savings-goals/\(id)/deletion"
        case .savingsGoalWithdrawalOptions: return "/savings-goals/withdrawal-options"
        case .savingsGoalWithdrawals(let id): return "/savings-goals/\(id)/withdrawals"

        // Net Worth
        case .assets: return "/assets"
        case .asset(let id): return "/assets/\(id)"
        case .assetHistory(let id, _): return "/assets/\(id)/history"
        case .assetBudgetImpact(let id, _): return "/assets/\(id)/budget-impact"
        case .assetSnapshots: return "/assets/snapshots"
        case .assetTransfers: return "/assets/transfers"
        case .assetTransfer(let id): return "/assets/transfers/\(id)"
        case .assetCategories: return "/asset-categories"
        case .assetCategory(let id): return "/asset-categories/\(id)"

        // Currency
        case .currencyRate: return "/currency/rate"

        // What's New
        case .whatsNewIos: return "/whats-new/ios"

        // Feedback
        case .feedback: return "/feedback"
        case .feedbackStatus: return "/feedback/status"
        case .suggestion: return "/suggestions"

        // Encryption
        case .encryptionVaultStatus: return "/encryption/vault-status"
        case .encryptionSalt: return "/encryption/salt"
        case .encryptionValidateKey: return "/encryption/validate-key"
        case .encryptionSetupRecovery: return "/encryption/setup-recovery"
        case .encryptionRegenerateRecovery: return "/encryption/regenerate-recovery"
        case .encryptionRecover: return "/encryption/recover"
        case .encryptionVerifyRecoveryKey: return "/encryption/verify-recovery-key"
        case .encryptionChangePin: return "/encryption/change-pin"

        // Agent connections
        case .mcpConnections: return "/mcp/connections"
        case .mcpConnection(let id): return "/mcp/connections/\(id)"
        case .mcpConnectionActivity(let id, _): return "/mcp/connections/\(id)/activity"
        }
    }

    // MARK: - URL Request

    private var queryItems: [URLQueryItem] {
        switch self {
        case let .budgetsSparse(fields, limit, year):
            [URLQueryItem(name: "fields", value: fields)]
                + (limit.map { [URLQueryItem(name: "limit", value: String($0))] } ?? [])
                + (year.map { [URLQueryItem(name: "year", value: String($0))] } ?? [])
        case let .budgetDelete(_, confirmLinks):
            [URLQueryItem(name: "confirmLinks", value: String(confirmLinks))]
        case let .budgetLinesSavingsWithdrawalDelete(_, scope):
            [URLQueryItem(name: "scope", value: scope)]
        case let .savingsGoalFutureLines(_, targetDate?):
            [URLQueryItem(name: "targetDate", value: targetDate)]
        case let .assetBudgetImpact(_, separatedFromBudget):
            [URLQueryItem(name: "separatedFromBudget", value: String(separatedFromBudget))]
        case let .assetHistory(_, cursor?):
            [URLQueryItem(name: "cursor", value: cursor)]
        case let .currencyRate(base, target):
            [URLQueryItem(name: "base", value: base.rawValue), URLQueryItem(name: "target", value: target.rawValue)]
        case let .mcpConnectionActivity(_, limit):
            [URLQueryItem(name: "limit", value: String(limit))]
        case let .whatsNewIos(currentVersion, lastSeenVersion, locale):
            [
                URLQueryItem(name: "currentVersion", value: currentVersion),
                URLQueryItem(name: "lastSeenVersion", value: lastSeenVersion),
                URLQueryItem(name: "locale", value: locale.rawValue)
            ]
        default:
            []
        }
    }

    /// A GET until the caller of `APIClient` passes another `method`.
    func urlRequest(baseURL: URL) -> URLRequest {
        let url = baseURL.appendingPathComponent(path)
        var request = URLRequest(url: queryItems.isEmpty ? url : url.appending(queryItems: queryItems))
        request.timeoutInterval = AppConfiguration.requestTimeout
        return request
    }
}

enum HTTPMethod: String {
    case get = "GET"
    case post = "POST"
    case put = "PUT"
    case patch = "PATCH"
    case delete = "DELETE"
}
