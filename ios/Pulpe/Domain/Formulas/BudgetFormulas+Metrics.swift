import Foundation

extension BudgetFormulas {
    /// Sum amounts of transactions matching a kind predicate
    private static func consumed(_ txs: [Transaction], where matches: (TransactionKind) -> Bool) -> Decimal {
        txs.filter { matches($0.kind) }.reduce(.zero) { $0 + $1.amount }
    }

    /// Calculate all metrics at once using envelope logic
    /// Performance: O(n+m) with Dictionary-based indexing
    static func calculateAllMetrics(
        budgetLines: [BudgetLine],
        transactions: [Transaction] = [],
        rollover: Decimal = 0
    ) -> Metrics {
        let txsByLineId = Dictionary(grouping: transactions, by: { $0.budgetLineId ?? "" })
        var totalIncome: Decimal = 0
        var totalExpenses: Decimal = 0
        var totalSavings: Decimal = 0

        for line in budgetLines {
            guard !(line.isRollover ?? false) else { continue }
            let lineTxs = txsByLineId[line.id] ?? []

            switch line.kind {
            case .income:
                totalIncome += max(line.amount, consumed(lineTxs) { $0 == .income })
            case .expense:
                totalExpenses += max(line.amount, consumed(lineTxs) { $0.isOutflow })
            case .saving:
                let savingsConsumed = consumed(lineTxs) { $0 == .saving }
                totalExpenses += max(line.amount, savingsConsumed)
                totalSavings += max(line.amount, savingsConsumed)
            }
        }

        for tx in txsByLineId[""] ?? [] {
            if tx.kind == .income { totalIncome += tx.amount }
            if tx.kind.isOutflow { totalExpenses += tx.amount }
            if tx.kind == .saving { totalSavings += tx.amount }
        }

        let available = totalIncome + rollover
        let endingBalance = calculateEndingBalance(available: available, totalExpenses: totalExpenses)
        return Metrics(
            totalIncome: totalIncome, totalExpenses: totalExpenses, totalSavings: totalSavings,
            available: available, endingBalance: endingBalance, remaining: endingBalance,
            rollover: rollover
        )
    }

    /// Calculate realized income (only checked items), using the envelope logic of
    /// `calculateRealizedExpenses`.
    ///
    /// Realized flows (income/expenses/savings) EXCLUDE virtual rollover lines: the report
    /// is not money that moved this month, and the planned side (`calculateAllMetrics`)
    /// routes it through `available`, not the flows. The rollover reaches the realized
    /// BALANCE via the explicit `rollover` parameter instead — the always-checked virtual
    /// line would otherwise inflate "Pointé"/"Dépense réalisée" by the carried report.
    static func calculateRealizedIncome(
        budgetLines: [BudgetLine],
        transactions: [Transaction] = []
    ) -> Decimal {
        let checkedTxsByLineId = Dictionary(
            grouping: transactions.filter(\.isChecked), by: { $0.budgetLineId ?? "" }
        )
        var total = consumed(checkedTxsByLineId[""] ?? []) { $0 == .income }

        for line in budgetLines {
            guard line.kind == .income, !(line.isRollover ?? false) else { continue }
            let received = consumed(checkedTxsByLineId[line.id] ?? []) { $0 == .income }
            total += line.isChecked ? max(line.amount, received) : received
        }

        return total
    }

    /// Calculate realized metrics. `rollover` carries the previous month's report into the
    /// balance — the flows exclude the virtual rollover line (see `calculateRealizedIncome`).
    static func calculateRealizedMetrics(
        budgetLines: [BudgetLine],
        transactions: [Transaction] = [],
        rollover: Decimal = 0
    ) -> RealizedMetrics {
        let realizedIncome = calculateRealizedIncome(budgetLines: budgetLines, transactions: transactions)
        let realizedExpenses = calculateRealizedExpenses(budgetLines: budgetLines, transactions: transactions)
        let realizedBalance = realizedIncome - realizedExpenses + rollover

        let checkedCount = budgetLines.filter { $0.isChecked }.count + transactions.filter { $0.isChecked }.count
        let totalCount = budgetLines.count + transactions.count

        let checkedSavingsAmount = calculateRealizedSavings(budgetLines: budgetLines, transactions: transactions)

        return RealizedMetrics(
            realizedIncome: realizedIncome,
            realizedExpenses: realizedExpenses,
            realizedBalance: realizedBalance,
            checkedItemsCount: checkedCount,
            totalItemsCount: totalCount,
            checkedSavingsAmount: checkedSavingsAmount
        )
    }
}
