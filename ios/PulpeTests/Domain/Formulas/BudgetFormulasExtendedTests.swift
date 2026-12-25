import Foundation
@testable import Pulpe
import Testing

struct BudgetFormulasExtendedTests {
    // MARK: - Consumption Calculations

    @Test func calculateConsumption_normalCase_returnsCorrectValues() {
        let line = TestDataFactory.createBudgetLine(id: "1", amount: 500, kind: .expense)
        let transactions = [
            TestDataFactory.createTransaction(id: "tx-1", budgetLineId: "1", amount: 200, kind: .expense),
            TestDataFactory.createTransaction(id: "tx-2", budgetLineId: "1", amount: 100, kind: .expense)
        ]
        let consumption = BudgetFormulas.calculateConsumption(for: line, transactions: transactions)
        #expect(consumption.allocated == 300)
        #expect(consumption.available == 200)
        #expect(abs(consumption.percentage - 60) < 0.01)
        #expect(!consumption.isNearLimit)
        #expect(!consumption.isOverBudget)
    }

    @Test func calculateConsumption_zeroAmount_returnsZeroPercentage() {
        let line = TestDataFactory.createBudgetLine(id: "1", amount: 0, kind: .expense)
        let transactions = [
            TestDataFactory.createTransaction(id: "tx-1", budgetLineId: "1", amount: 50, kind: .expense)
        ]
        let consumption = BudgetFormulas.calculateConsumption(for: line, transactions: transactions)
        #expect(consumption.allocated == 50)
        #expect(consumption.percentage == 0)
    }

    @Test func calculateConsumption_overBudget_exceeds100Percent() {
        let line = TestDataFactory.createBudgetLine(id: "1", amount: 200, kind: .expense)
        let transactions = [
            TestDataFactory.createTransaction(id: "tx-1", budgetLineId: "1", amount: 300, kind: .expense)
        ]
        let consumption = BudgetFormulas.calculateConsumption(for: line, transactions: transactions)
        #expect(consumption.isOverBudget)
        #expect(consumption.percentage > 100)
        #expect(consumption.available == -100)
    }

    @Test func calculateConsumption_at80Percent_isNearLimit() {
        let line = TestDataFactory.createBudgetLine(id: "1", amount: 1000, kind: .expense)
        let transactions = [
            TestDataFactory.createTransaction(id: "tx-1", budgetLineId: "1", amount: 800, kind: .expense)
        ]
        let consumption = BudgetFormulas.calculateConsumption(for: line, transactions: transactions)
        #expect(consumption.isNearLimit)
        #expect(!consumption.isOverBudget)
    }

    @Test func calculateConsumption_noTransactions_returnsZero() {
        let line = TestDataFactory.createBudgetLine(id: "1", amount: 500, kind: .expense)
        let consumption = BudgetFormulas.calculateConsumption(for: line, transactions: [])
        #expect(consumption.allocated == 0)
        #expect(consumption.available == 500)
        #expect(consumption.percentage == 0)
        #expect(!consumption.isNearLimit)
        #expect(!consumption.isOverBudget)
    }

    @Test func calculateConsumption_ignoresUnrelatedTransactions() {
        let line = TestDataFactory.createBudgetLine(id: "1", amount: 500, kind: .expense)
        let transactions = [
            TestDataFactory.createTransaction(id: "tx-1", budgetLineId: "other", amount: 300, kind: .expense),
            TestDataFactory.createTransaction(id: "tx-2", budgetLineId: "1", amount: 100, kind: .expense)
        ]
        let consumption = BudgetFormulas.calculateConsumption(for: line, transactions: transactions)
        #expect(consumption.allocated == 100)
    }

    // MARK: - Realized Metrics

    @Test func calculateRealizedMetrics_countsCheckedItems() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "1", amount: 500, kind: .expense, isChecked: true),
            TestDataFactory.createBudgetLine(id: "2", amount: 300, kind: .expense, isChecked: false)
        ]
        let transactions = [
            TestDataFactory.createTransaction(id: "tx-1", amount: 100, kind: .expense, isChecked: true)
        ]
        let metrics = BudgetFormulas.calculateRealizedMetrics(
            budgetLines: lines,
            transactions: transactions
        )
        // 2 checked (line1 + tx1) out of 3 total
        #expect(metrics.checkedItemsCount == 2)
        #expect(metrics.totalItemsCount == 3)
    }

    @Test func calculateRealizedMetrics_emptyItems_countsNothing() {
        let metrics = BudgetFormulas.calculateRealizedMetrics(budgetLines: [], transactions: [])
        #expect(metrics.checkedItemsCount == 0)
        #expect(metrics.totalItemsCount == 0)
    }

    @Test func calculateRealizedMetrics_checkedSavingsAmount() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "1", amount: 200, kind: .saving, isChecked: true),
            TestDataFactory.createBudgetLine(id: "2", amount: 300, kind: .saving, isChecked: false),
            TestDataFactory.createBudgetLine(id: "3", amount: 500, kind: .expense, isChecked: true)
        ]
        let metrics = BudgetFormulas.calculateRealizedMetrics(budgetLines: lines)
        #expect(metrics.checkedSavingsAmount == 200)
    }

    // MARK: - Template Totals

    @Test func calculateTemplateTotals_sumsCorrectly() {
        let date = TestDataFactory.fixedDate
        let lines = [
            TemplateLine(
                id: "1", templateId: "t1", name: "Salaire", amount: 5000,
                kind: .income, recurrence: .fixed, description: "",
                createdAt: date, updatedAt: date
            ),
            TemplateLine(
                id: "2", templateId: "t1", name: "Loyer", amount: 1500,
                kind: .expense, recurrence: .fixed, description: "",
                createdAt: date, updatedAt: date
            ),
            TemplateLine(
                id: "3", templateId: "t1", name: "Épargne", amount: 500,
                kind: .saving, recurrence: .fixed, description: "",
                createdAt: date, updatedAt: date
            )
        ]
        let totals = BudgetFormulas.calculateTemplateTotals(lines: lines)
        #expect(totals.totalIncome == 5000)
        #expect(totals.totalExpenses == 2000)
        #expect(totals.balance == 3000)
    }

    // MARK: - Metrics Edge Cases

    @Test func metrics_usagePercentage_zeroAvailable_returnsZero() {
        let lines = [TestDataFactory.createBudgetLine(id: "1", amount: 500, kind: .expense)]
        let metrics = BudgetFormulas.calculateAllMetrics(budgetLines: lines)
        #expect(metrics.usagePercentage == 0)
    }

    @Test func metrics_isDeficit_whenRemainingNegative() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "1", amount: 1000, kind: .income),
            TestDataFactory.createBudgetLine(id: "2", amount: 1500, kind: .expense)
        ]
        let metrics = BudgetFormulas.calculateAllMetrics(budgetLines: lines)
        #expect(metrics.isDeficit)
        #expect(metrics.remaining == -500)
    }

    @Test func metrics_isDeficit_falseWhenPositive() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "1", amount: 3000, kind: .income),
            TestDataFactory.createBudgetLine(id: "2", amount: 1000, kind: .expense)
        ]
        let metrics = BudgetFormulas.calculateAllMetrics(budgetLines: lines)
        #expect(!metrics.isDeficit)
    }

    // MARK: - Emotion State (DA §3.1: 3-state system)

    @Test func emotionState_comfortable_whenUsageBelow80Percent() {
        // 79% usage → comfortable
        let lines = [
            TestDataFactory.createBudgetLine(id: "1", amount: 1000, kind: .income),
            TestDataFactory.createBudgetLine(id: "2", amount: 790, kind: .expense)
        ]
        let metrics = BudgetFormulas.calculateAllMetrics(budgetLines: lines)
        #expect(metrics.emotionState == .comfortable)
    }

    @Test func emotionState_tight_atExactly80Percent() {
        // 80% usage → tight (boundary)
        let lines = [
            TestDataFactory.createBudgetLine(id: "1", amount: 1000, kind: .income),
            TestDataFactory.createBudgetLine(id: "2", amount: 800, kind: .expense)
        ]
        let metrics = BudgetFormulas.calculateAllMetrics(budgetLines: lines)
        #expect(metrics.emotionState == .tight)
    }

    @Test func emotionState_tight_between80And100Percent() {
        // 90% usage → tight
        let lines = [
            TestDataFactory.createBudgetLine(id: "1", amount: 1000, kind: .income),
            TestDataFactory.createBudgetLine(id: "2", amount: 900, kind: .expense)
        ]
        let metrics = BudgetFormulas.calculateAllMetrics(budgetLines: lines)
        #expect(metrics.emotionState == .tight)
    }

    @Test func emotionState_tight_atExactly100Percent() {
        // 100% usage, remaining = 0 → tight (not deficit)
        let lines = [
            TestDataFactory.createBudgetLine(id: "1", amount: 1000, kind: .income),
            TestDataFactory.createBudgetLine(id: "2", amount: 1000, kind: .expense)
        ]
        let metrics = BudgetFormulas.calculateAllMetrics(budgetLines: lines)
        #expect(metrics.emotionState == .tight)
        #expect(!metrics.isDeficit)
    }

    @Test func emotionState_deficit_whenRemainingNegative() {
        // 120% usage, remaining < 0 → deficit
        let lines = [
            TestDataFactory.createBudgetLine(id: "1", amount: 1000, kind: .income),
            TestDataFactory.createBudgetLine(id: "2", amount: 1200, kind: .expense)
        ]
        let metrics = BudgetFormulas.calculateAllMetrics(budgetLines: lines)
        #expect(metrics.emotionState == .deficit)
    }

    @Test func calculateAllMetrics_withEmptyData_returnsZerosAndComfortable() {
        let metrics = BudgetFormulas.calculateAllMetrics(budgetLines: [])
        #expect(metrics.totalIncome == 0)
        #expect(metrics.totalExpenses == 0)
        #expect(metrics.totalSavings == 0)
        #expect(metrics.available == 0)
        #expect(metrics.endingBalance == 0)
        #expect(metrics.emotionState == .comfortable)
    }
}

extension BudgetFormulasExtendedTests {
    // MARK: - Emotion State (static — optional Decimal? paths)

    @Test func emotionState_static_nilRemaining_returnsComfortable() {
        let result = BudgetFormulas.emotionState(
            remaining: nil, totalIncome: 1000, totalExpenses: 900, rollover: nil
        )
        #expect(result == .comfortable)
    }

    @Test func emotionState_static_nilExpenses_returnsComfortable() {
        let result = BudgetFormulas.emotionState(
            remaining: 100, totalIncome: 1000, totalExpenses: nil, rollover: nil
        )
        #expect(result == .comfortable)
    }

    @Test func emotionState_static_allNilExceptPositiveRemaining_returnsComfortable() {
        // totalIncome=nil, rollover=nil → available=0 → guard returns .comfortable
        let result = BudgetFormulas.emotionState(
            remaining: 100, totalIncome: nil, totalExpenses: nil, rollover: nil
        )
        #expect(result == .comfortable)
    }

    @Test func emotionState_static_negativeRemaining_returnsDeficit() {
        let result = BudgetFormulas.emotionState(
            remaining: -50, totalIncome: 1000, totalExpenses: 1050, rollover: nil
        )
        #expect(result == .deficit)
    }

    @Test func emotionState_static_tightUsage_returnsTight() {
        let result = BudgetFormulas.emotionState(
            remaining: 100, totalIncome: 1000, totalExpenses: 900, rollover: nil
        )
        #expect(result == .tight)
    }

    /// Same fixture as the line above plus a rollover: it counts as available,
    /// so it pulls the same budget back out of tight.
    @Test func emotionState_static_rolloverWidensAvailable_returnsComfortable() {
        let result = BudgetFormulas.emotionState(
            remaining: 100, totalIncome: 1000, totalExpenses: 900, rollover: 200
        )
        #expect(result == .comfortable)
    }
}

@Suite("Budget money rounding")
struct BudgetMoneyRoundingTests {
    @Test func consumptionQuantizesAvailableToCents() {
        let line = TestDataFactory.createBudgetLine(id: "1", amount: 58.50, kind: .expense)
        let dust = TestDataFactory.createTransaction(
            id: "tx-dust", budgetLineId: "1", amount: 58.504, kind: .expense
        )
        let cent = TestDataFactory.createTransaction(
            id: "tx-cent", budgetLineId: "1", amount: 58.55, kind: .expense
        )

        let dustConsumption = BudgetFormulas.calculateConsumption(for: line, transactions: [dust])
        let centConsumption = BudgetFormulas.calculateConsumption(for: line, transactions: [cent])
        #expect(dustConsumption.available == 0)
        #expect(!dustConsumption.isOverBudget)
        #expect(dustConsumption.isNearLimit)
        #expect(centConsumption.available == -0.05)
        #expect(centConsumption.isOverBudget)
    }

    @Test func endingBalanceUsesCentPrecisionForBudgetState() {
        #expect(BudgetFormulas.calculateEndingBalance(available: 58.50, totalExpenses: 58.50) == 0)
        #expect(BudgetFormulas.calculateEndingBalance(available: 58.50, totalExpenses: 58.504) == 0)
        #expect(BudgetFormulas.calculateEndingBalance(available: 58.50, totalExpenses: 58.51) == -0.01)
        #expect(BudgetFormulas.calculateEndingBalance(available: 58.50, totalExpenses: 58.55) == -0.05)
    }

    @Test func metricsQuantizeSubCentDustBeforeChoosingDeficitState() {
        let lines = [
            TestDataFactory.createBudgetLine(id: "income", amount: 58.50, kind: .income),
            TestDataFactory.createBudgetLine(id: "expense", amount: 58.504, kind: .expense)
        ]
        let metrics = BudgetFormulas.calculateAllMetrics(budgetLines: lines)

        #expect(metrics.remaining == 0)
        #expect(!metrics.isDeficit)
        #expect(metrics.emotionState == .tight)
        #expect(BudgetFormulas.emotionState(
            remaining: -0.004, totalIncome: 100, totalExpenses: 100.004, rollover: nil
        ) == .tight)
        #expect(BudgetFormulas.emotionState(
            remaining: -0.01, totalIncome: 100, totalExpenses: 100.01, rollover: nil
        ) == .deficit)
    }
}
