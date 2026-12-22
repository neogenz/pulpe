import Foundation

/// « Suivi du budget » in lines: from the pointed balance to the disponible, and what is
/// pointed of each kind against its plan.
struct RealizedBalancePresentation {
    let metrics: BudgetFormulas.Metrics
    let realizedMetrics: BudgetFormulas.RealizedMetrics
    var locale = AppLocale.currentUILocale

    struct Row: Equatable {
        let title: String
        var caption: String?
        let amount: Decimal
    }

    /// Plus what is still to come in, minus what is still to go out. The outflow is the rest of
    /// the gap, so the lines always add up to the disponible. It is never negative: the rollover
    /// cancels out, leaving totalExpenses − realizedExpenses (plus any income beyond plan), and a
    /// pointed envelope never exceeds its envelope.
    var rows: [Row] {
        let checked = realizedMetrics.checkedItemsCount
        let unchecked = realizedMetrics.totalItemsCount - checked
        let incoming = max(metrics.totalIncome - realizedMetrics.realizedIncome, 0)
        let outgoing = realizedMetrics.realizedBalance + incoming - metrics.remaining

        var rows = [Row(
            title: AppLocale.string("Pointé", locale: locale),
            caption: realizedMetrics.totalItemsCount == 0 ? nil :
                AppLocale.string("\(checked) pointées", locale: locale) + ", "
                    + AppLocale.string("\(unchecked) à pointer", locale: locale),
            amount: realizedMetrics.realizedBalance
        )]
        if incoming.rounded(2) > 0 {
            rows.append(Row(title: AppLocale.string("À recevoir", locale: locale), amount: incoming))
        }
        if outgoing.rounded(2) > 0 {
            rows.append(Row(
                title: AppLocale.string("realizedBalance.toGoOut", locale: locale),
                // More income than planned is part of this gap, and is neither.
                caption: realizedMetrics.realizedIncome <= metrics.totalIncome
                    ? AppLocale.string("Dépenses et épargne", locale: locale) : nil,
                amount: -outgoing
            ))
        }
        return rows
    }

    var plannedSpending: Decimal { metrics.totalExpenses - metrics.totalSavings }

    /// How far the pointed spending is past its plan, or zero; less than a cent is not an overrun.
    var overrun: Decimal { max((realizedMetrics.realizedSpending - plannedSpending).rounded(2), 0) }

    /// Full once the plan is passed, and for spending no prévision planned.
    static func progress(_ actual: Decimal, of planned: Decimal) -> Double {
        guard planned > 0 else { return actual > 0 ? 1 : 0 }
        return min(max(NSDecimalNumber(decimal: actual / planned).doubleValue, 0), 1)
    }
}
