import Foundation
@testable import Pulpe

/// Factory to create test data with sensible defaults
enum TestDataFactory {
    // MARK: - Fixed Dates for Testing

    static let fixedDate = Date(timeIntervalSince1970: 1704067200) // 2024-01-01 00:00:00 UTC
    static let fixedCheckedDate = Date(timeIntervalSince1970: 1704153600) // 2024-01-02 00:00:00 UTC

    // MARK: - Client Key for Testing

    /// A valid 64-hex-char client key used across test suites that touch ClientKeyManager.
    static let testClientKey =
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

    // MARK: - BudgetLine Factory

    static func createBudgetLine(
        id: String = "test-line-1",
        budgetId: String = "test-budget-1",
        name: String = "Test Line",
        amount: Decimal = 1000,
        kind: TransactionKind = .expense,
        recurrence: TransactionRecurrence = .fixed,
        isChecked: Bool = false,
        checkedAt: Date? = nil,
        isRollover: Bool = false,
        accountId: String? = nil
    ) -> BudgetLine {
        var line = BudgetLine(
            id: id,
            budgetId: budgetId,
            templateLineId: nil,
            savingsGoalId: nil,
            name: name,
            amount: amount,
            kind: kind,
            recurrence: recurrence,
            isManuallyAdjusted: false,
            checkedAt: checkedAt ?? (isChecked ? fixedCheckedDate : nil),
            createdAt: fixedDate,
            updatedAt: fixedDate,
            isRollover: isRollover,
            rolloverSourceBudgetId: nil
        )
        line.accountId = accountId
        return line
    }

    // MARK: - Transaction Factory

    static func createTransaction(
        id: String = "test-tx-1",
        budgetId: String = "test-budget-1",
        budgetLineId: String? = nil,
        name: String = "Test Transaction",
        amount: Decimal = 100,
        kind: TransactionKind = .expense,
        isChecked: Bool = false,
        sourceSavingsGoalId: String? = nil,
        sourceSavingsGoalName: String? = nil,
        accountId: String? = nil,
        assetId: String? = nil
    ) -> Transaction {
        var transaction = Transaction(
            id: id,
            budgetId: budgetId,
            budgetLineId: budgetLineId,
            name: name,
            amount: amount,
            kind: kind,
            transactionDate: fixedDate,
            category: nil,
            checkedAt: isChecked ? fixedCheckedDate : nil,
            createdAt: fixedDate,
            updatedAt: fixedDate,
            sourceSavingsGoalId: sourceSavingsGoalId,
            sourceSavingsGoalName: sourceSavingsGoalName
        )
        transaction.accountId = accountId
        transaction.assetId = assetId
        return transaction
    }

    // MARK: - BudgetSparse Factory

    static func createBudgetSparse(
        id: String = "test-sparse-1",
        month: Int? = 1,
        year: Int? = 2025,
        totalExpenses: Decimal? = nil,
        totalSavings: Decimal? = nil,
        totalIncome: Decimal? = nil,
        remaining: Decimal? = nil,
        rollover: Decimal? = nil
    ) -> BudgetSparse {
        BudgetSparse(
            id: id,
            month: month,
            year: year,
            totalExpenses: totalExpenses,
            totalSavings: totalSavings,
            totalIncome: totalIncome,
            remaining: remaining,
            rollover: rollover
        )
    }

    /// One month's net flow (income − expenses) for `createMonthlyLedger`.
    struct LedgerEntry {
        let month: Int
        let year: Int
        let net: Decimal
    }

    /// Builds sparse budgets from raw monthly nets using the canonical cumulative rule —
    /// the backend SOT (`recalculate-budget-balances` + `shared/budget-formulas`):
    ///   `rollover_M`  = Σ nets of every prior month (opening balance, carried cross-year)
    ///   `remaining_M` = Σ nets up to and including M (cumulative closing balance)
    /// Use this for any multi-month / multi-year aggregation fixture so tests can never
    /// silently diverge from the real `remaining`/`rollover` semantics. (PUL-263)
    static func createMonthlyLedger(_ entries: [LedgerEntry]) -> [BudgetSparse] {
        let ordered = entries.sorted { ($0.year, $0.month) < ($1.year, $1.month) }
        var cumulative: Decimal = 0
        return ordered.map { entry in
            let opening = cumulative
            cumulative += entry.net
            return createBudgetSparse(
                id: "\(entry.year)-\(entry.month)",
                month: entry.month,
                year: entry.year,
                remaining: cumulative,
                rollover: opening
            )
        }
    }

    // MARK: - Budget Factory

    static func createBudget(
        id: String = "test-budget-1",
        month: Int = 1,
        year: Int = 2025,
        rollover: Decimal = 0,
        remaining: Decimal? = nil,
        previousBudgetId: String? = nil
    ) -> Budget {
        Budget(
            id: id,
            month: month,
            year: year,
            description: "Test Budget",
            userId: "test-user",
            templateId: "test-template",
            endingBalance: nil,
            rollover: rollover,
            remaining: remaining,
            previousBudgetId: previousBudgetId,
            createdAt: fixedDate,
            updatedAt: fixedDate
        )
    }

    // MARK: - Savings Goal Progress Factory

    static func createGoalProgress(
        goalId: String = "goal", confirmed: Decimal, targetAmount: Decimal? = 1_200, targetDate: String? = nil,
        isOverdue: Bool = false, suggestCompletion: Bool = false, monthsRemaining: Int = 8,
        months: [SavingsGoalPlanMonth] = []
    ) -> SavingsGoalProgress {
        SavingsGoalProgress(
            goalId: goalId, status: .active, targetAmount: targetAmount, targetDate: targetDate,
            plannedCumulative: 0, confirmed: confirmed, initialAmount: 0, achievementPercent: 25,
            monthsElapsed: 0, monthsRemaining: monthsRemaining,
            isOverdue: isOverdue, pace: 0, confirmedPace: 0, required: nil, projected: nil, paceStatus: nil,
            suggestCompletion: suggestCompletion, linkedLineCount: months.count, originalTargetAmount: nil,
            originalCurrency: nil, targetCurrency: nil, exchangeRate: nil, months: months
        )
    }

    // MARK: - Savings Goal Deletion Factory

    /// The deletion preview, with everything at zero. Three suites build one to
    /// exercise a different facet (budget ordering, mode selection, kept
    /// incomes), so each overrides only the counts its own case is about.
    static func createDeletionSummary(
        budgetCount: Int = 0,
        transactionCount: Int = 0,
        transactionTotal: Decimal = 0,
        withdrawals: [SavingsGoalWithdrawal] = []
    ) -> SavingsGoalDeletionSummary {
        SavingsGoalDeletionSummary(
            templateLineCount: 0,
            templateLineTotal: 0,
            budgetCount: budgetCount,
            budgetLineCount: 0,
            budgetLineTotal: 0,
            transactionCount: transactionCount,
            transactionTotal: transactionTotal,
            withdrawalCount: withdrawals.count,
            withdrawalTotal: withdrawals.reduce(Decimal.zero) { $0 + $1.amount }
        )
    }

    static func createDeletionImpact(
        goalId: String = "goal-1",
        summary: SavingsGoalDeletionSummary = createDeletionSummary(),
        budgets: [SavingsGoalDeletionBudget] = [],
        withdrawals: [SavingsGoalWithdrawal] = []
    ) -> SavingsGoalDeletionImpact {
        SavingsGoalDeletionImpact(
            goalId: goalId,
            summary: summary,
            templateLines: [],
            budgets: budgets,
            withdrawals: withdrawals,
            revision: SavingsGoalDeletionRevision(
                templateLines: [],
                budgetLines: [],
                transactions: []
            )
        )
    }

    // MARK: - Net worth

    static func makeAsset(
        id: String = "a1",
        categoryId: String = "c1",
        name: String = "UBS",
        currency: SupportedCurrency = .chf,
        direction: AssetDirection = .own,
        inPulpe: Bool = false,
        archivedAt: Date? = nil,
        latestValue: Decimal = 1000,
        recordedValue: Decimal? = nil,
        latestRecordedAt: Date = fixedDate,
        separatedFromBudget: Bool = false,
        holdingAccountId: String? = nil
    ) -> Asset {
        Asset(
            id: id, categoryId: categoryId, name: name, currency: currency, direction: direction,
            inPulpe: inPulpe, archivedAt: archivedAt, latestValue: latestValue,
            recordedValue: recordedValue ?? latestValue, latestRecordedAt: latestRecordedAt,
            convertedValue: latestValue, separatedFromBudget: separatedFromBudget,
            holdingAccountId: holdingAccountId
        )
    }

    static func makeNetWorth(
        assets: [Asset] = [makeAsset()],
        categories: [AssetCategory] = [AssetCategory(id: "c1", name: "Comptes", total: 1000)]
    ) -> NetWorth {
        NetWorth(
            totals: NetWorthTotals(baseCurrency: .chf, gross: 1000, debts: 0, net: 1000, incomplete: false),
            categories: categories,
            assets: assets
        )
    }
}
