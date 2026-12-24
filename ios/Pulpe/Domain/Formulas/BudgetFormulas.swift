import Foundation

/// Budget calculation formulas - Single Source of Truth
/// Port of shared/src/calculators/budget-formulas.ts
enum BudgetFormulas {
    /// DA section 3.1: threshold separating "comfortable" from "tight"
    static let tightBudgetThreshold: Double = 80

    // MARK: - Display Budget Lines

    /// Budget lines augmented with a virtual rollover line when rollover != 0.
    /// Shared by CurrentMonthStore and BudgetDetailsViewModel.
    static func displayBudgetLines(base: [BudgetLine], budget: Budget?) -> [BudgetLine] {
        guard let budget, let rollover = budget.rollover, rollover != 0 else { return base }
        let rolloverLine = BudgetLine.rolloverLine(
            amount: rollover,
            budgetId: budget.id,
            sourceBudgetId: budget.previousBudgetId
        )
        return [rolloverLine] + base
    }

    // MARK: - Metrics Result

    struct Metrics: Equatable, Sendable {
        let totalIncome: Decimal
        let totalExpenses: Decimal
        let totalSavings: Decimal
        let available: Decimal
        let endingBalance: Decimal
        let remaining: Decimal
        let rollover: Decimal

        /// Percentage of budget used (0-100+)
        var usagePercentage: Double {
            guard available > 0 else { return 0 }
            let used = totalExpenses
            return Double(truncating: (used / available * 100) as NSDecimalNumber)
        }

        /// Whether the budget is in deficit
        var isDeficit: Bool {
            remaining.rounded(2) < 0
        }

        /// DA §3.1: 3-state emotion zone — comfortable (<80%), tight (80-100%), deficit (>100%)
        var emotionState: EmotionState {
            BudgetFormulas.emotionState(
                remaining: remaining,
                totalIncome: totalIncome,
                totalExpenses: totalExpenses,
                rollover: rollover
            )
        }
    }

    /// Budget emotion states for UI tinting (hero card, background zones)
    enum EmotionState: Equatable, Sendable {
        case comfortable, tight, deficit
    }

    /// SOT: Compute emotion state from raw values.
    /// Used by both `Metrics.emotionState` and budget list hero card.
    static func emotionState(
        remaining: Decimal?,
        totalIncome: Decimal?,
        totalExpenses: Decimal?,
        rollover: Decimal?
    ) -> EmotionState {
        guard let remaining else { return .comfortable }
        if remaining.rounded(2) < 0 { return .deficit }
        let available = (totalIncome ?? 0) + (rollover ?? 0)
        guard available > 0 else { return .comfortable }
        let usagePercentage = Double(truncating: ((totalExpenses ?? 0) / available * 100) as NSDecimalNumber)
        if usagePercentage >= tightBudgetThreshold { return .tight }
        return .comfortable
    }

    // MARK: - Realized Metrics

    struct RealizedMetrics: Equatable, Sendable {
        let realizedIncome: Decimal
        let realizedExpenses: Decimal
        let realizedBalance: Decimal
        let checkedItemsCount: Int
        let totalItemsCount: Int
        let checkedSavingsAmount: Decimal

        /// Realized outflows that are actually *dépense* — savings transfers excluded.
        /// `realizedExpenses` sums every checked outflow, and `TransactionKind.isOutflow`
        /// is true for `.saving`, so épargne would otherwise be reported as money spent.
        /// Mirrors the planned side's `totalExpenses - totalSavings`.
        var realizedSpending: Decimal { realizedExpenses - checkedSavingsAmount }
    }

    // MARK: - Envelope Totals

    /// The amounts per budget line id; the free transactions (no `budgetLineId`) are under "".
    private static func consumedByLine(_ transactions: [Transaction]) -> [String: Decimal] {
        transactions.reduce(into: [:]) { $0[$1.budgetLineId ?? "", default: 0] += $1.amount }
    }

    /// Allocated transactions are covered by their envelope: max(line.amount, consumed).
    /// Free transactions are added on top.
    private static func envelopeTotal(
        _ budgetLines: [BudgetLine],
        _ transactions: [Transaction],
        where matches: (TransactionKind) -> Bool
    ) -> Decimal {
        let consumed = consumedByLine(transactions.filter { matches($0.kind) })
        return budgetLines
            .filter { matches($0.kind) && $0.isRollover != true }
            .reduce(consumed["", default: 0]) { $0 + max($1.amount, consumed[$1.id, default: 0]) }
    }

    static func calculateTotalIncome(budgetLines: [BudgetLine], transactions: [Transaction] = []) -> Decimal {
        envelopeTotal(budgetLines, transactions) { $0 == .income }
    }

    /// Expenses and savings: savings are treated as expenses per SPECS.
    static func calculateTotalExpenses(budgetLines: [BudgetLine], transactions: [Transaction] = []) -> Decimal {
        envelopeTotal(budgetLines, transactions) { $0.isOutflow }
    }

    static func calculateTotalSavings(budgetLines: [BudgetLine], transactions: [Transaction] = []) -> Decimal {
        envelopeTotal(budgetLines, transactions) { $0 == .saving }
    }

    // MARK: - Realized Calculations (checked items only)

    /// - Checked envelope: max(envelope, consumed by checked transactions)
    /// - Unchecked envelope: sum of its checked transactions
    /// - Free transactions: counted directly when checked
    ///
    /// Realized flows (income/expenses/savings) EXCLUDE virtual rollover lines: the report
    /// is not money that moved this month, and the planned side (`calculateAllMetrics`)
    /// routes it through `available`, not the flows. The rollover reaches the realized
    /// BALANCE via the explicit `rollover` parameter instead — the always-checked virtual
    /// line would otherwise inflate "Pointé"/"Dépense réalisée" by the carried report.
    private static func realizedTotal(
        _ budgetLines: [BudgetLine],
        _ transactions: [Transaction],
        where matches: (TransactionKind) -> Bool
    ) -> Decimal {
        let consumed = consumedByLine(transactions.filter { $0.isChecked && matches($0.kind) })
        return budgetLines
            .filter { matches($0.kind) && $0.isRollover != true }
            .reduce(consumed["", default: 0]) { total, line in
                let spent = consumed[line.id, default: 0]
                return total + (line.isChecked ? max(line.amount, spent) : spent)
            }
    }

    static func calculateRealizedIncome(budgetLines: [BudgetLine], transactions: [Transaction] = []) -> Decimal {
        realizedTotal(budgetLines, transactions) { $0 == .income }
    }

    static func calculateRealizedExpenses(budgetLines: [BudgetLine], transactions: [Transaction] = []) -> Decimal {
        realizedTotal(budgetLines, transactions) { $0.isOutflow }
    }

    static func calculateRealizedSavings(budgetLines: [BudgetLine], transactions: [Transaction] = []) -> Decimal {
        realizedTotal(budgetLines, transactions) { $0 == .saving }
    }

    /// Calculate realized balance (checked income - checked expenses + rollover).
    /// The report enters here, not through the flows — same observable balance as when the
    /// always-checked virtual line inflated income (positive report) or expenses (negative).
    static func calculateRealizedBalance(
        budgetLines: [BudgetLine],
        transactions: [Transaction] = [],
        rollover: Decimal = 0
    ) -> Decimal {
        let realizedIncome = calculateRealizedIncome(budgetLines: budgetLines, transactions: transactions)
        let realizedExpenses = calculateRealizedExpenses(budgetLines: budgetLines, transactions: transactions)
        return realizedIncome - realizedExpenses + rollover
    }

    // MARK: - Core Formulas

    /// Calculate available amount
    /// Formula: available = totalIncome + rollover
    static func calculateAvailable(totalIncome: Decimal, rollover: Decimal) -> Decimal {
        totalIncome + rollover
    }

    /// Calculate ending balance
    /// Formula: endingBalance = available - totalExpenses
    static func calculateEndingBalance(available: Decimal, totalExpenses: Decimal) -> Decimal {
        available.rounded(2) - totalExpenses.rounded(2)
    }

    /// Calculate remaining (same as ending balance per SPECS)
    /// Formula: remaining = available - totalExpenses
    static func calculateRemaining(available: Decimal, totalExpenses: Decimal) -> Decimal {
        calculateEndingBalance(available: available, totalExpenses: totalExpenses)
    }

    // MARK: - Year Recap

    /// Closing balance of a budgeted year = the last budgeted month's cumulative `remaining`.
    /// `remaining` is already the cumulative ending balance (income + rollover − expenses), so the
    /// latest month carries the whole-year balance — including the opening balance brought forward
    /// from prior years. Summing per-month nets (`remaining − rollover`) drops that opening. (PUL-263)
    static func yearClosingBalance(_ budgets: [BudgetSparse]) -> Decimal {
        budgets.max { ($0.month ?? 0) < ($1.month ?? 0) }?.remaining ?? 0
    }

    // MARK: - Consumption Tracking

    struct Consumption: Equatable, Sendable {
        let allocated: Decimal
        let available: Decimal
        let percentage: Double

        var isOverBudget: Bool { available.rounded(2) < 0 }
        var isNearLimit: Bool { !isOverBudget && percentage >= BudgetFormulas.tightBudgetThreshold }
    }

    /// Calculate consumption for a budget line based on allocated transactions
    static func calculateConsumption(
        for budgetLine: BudgetLine,
        transactions: [Transaction]
    ) -> Consumption {
        let allocated = transactions
            .filter { $0.budgetLineId == budgetLine.id }
            .reduce(Decimal.zero) { $0 + $1.amount }

        let available = (budgetLine.amount - allocated).rounded(2)
        let percentage = budgetLine.amount > 0
            ? Double(truncating: (allocated / budgetLine.amount * 100) as NSDecimalNumber)
            : 0

        return Consumption(
            allocated: allocated,
            available: available,
            percentage: percentage
        )
    }

    // MARK: - Template Totals

    struct TemplateTotals: Equatable, Sendable {
        let totalIncome: Decimal
        let totalExpenses: Decimal
        let balance: Decimal
    }

    /// Calculate totals for a template
    static func calculateTemplateTotals(lines: [TemplateLine]) -> TemplateTotals {
        let income = lines
            .filter { $0.kind == .income }
            .reduce(Decimal.zero) { $0 + $1.amount }

        let expenses = lines
            .filter { $0.kind.isOutflow }
            .reduce(Decimal.zero) { $0 + $1.amount }

        return TemplateTotals(
            totalIncome: income,
            totalExpenses: expenses,
            balance: income - expenses
        )
    }
}
