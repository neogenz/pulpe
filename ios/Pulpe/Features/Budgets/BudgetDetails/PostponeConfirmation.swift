import SwiftUI

/// Reporting a one-off prévision to next month (V2 `Reporter`, PUL-22 CA10): what leaves this
/// month, what it does to its disponible, and that next month keeps its figure because the
/// report carries the amount over with the line.
struct PostponeConfirmation: ViewModifier {
    @Binding var line: BudgetLine?
    let dataStore: BudgetDataStore
    let currency: SupportedCurrency
    let onConfirm: (BudgetLine) -> Void
    @Environment(AssetStore.self) private var assetStore
    @Environment(FeatureFlagsStore.self) private var featureFlags

    func body(content: Content) -> some View {
        content.sheet(item: $line) { line in
            let next = dataStore.nextMonthLabel
            ImpactConfirmSheet(
                title: Self.title(nextMonth: next),
                message: Self.message(line: line, month: dataStore.budget?.month, nextMonth: next, currency: currency),
                impact: impact(of: line, nextMonth: next),
                currency: currency,
                primary: .init(title: AppLocale.string("Reporter"), accessibilityIdentifier: "postponeConfirmButton") {
                    onConfirm(line)
                }
            )
            .task { if featureFlags.isNetWorthEnabled { await assetStore.loadIfNeeded() } }
        }
    }

    private func impact(of line: BudgetLine, nextMonth: String?) -> ImpactConfirmSheet.Impact {
        let figures = dataStore.impactOfRemoving(lineId: line.id) {
            assetStore.informing($0, flagEnabled: featureFlags.isNetWorthEnabled)
        }
        let note = Self.note(
            line: line, budgetLines: dataStore.budgetLines,
            nextMonth: nextMonth, nextMonthRemaining: dataStore.nextMonthRemaining, currency: currency
        )
        let title = figures.forecastTitle(month: dataStore.budget?.month, currency: currency)
        return .init(title: title, figures: figures, note: note)
    }

    /// « Décembre reste à 1 200 : les 80 y arrivent avec le report. » Only a budget-side line
    /// travels with the report: a separated account's prévision is not in `budgetLines`.
    static func note(
        line: BudgetLine, budgetLines: [BudgetLine], nextMonth: String?, nextMonthRemaining: Decimal?,
        currency: SupportedCurrency
    ) -> String? {
        guard budgetLines.contains(where: { $0.id == line.id }), let nextMonth, let nextMonthRemaining else {
            return nil
        }
        return AppLocale.string("""
            \(nextMonth.capitalized) reste à \(nextMonthRemaining.asAmount(for: currency)) : \
            les \(line.amount.asAmount(for: currency)) y arrivent avec le report.
            """)
    }

    static func title(nextMonth: String?) -> String {
        guard let nextMonth else { return AppLocale.string("Reporter au mois suivant ?") }
        return AppLocale.string("Reporter en \(nextMonth) ?")
    }

    /// « Les 80 de Cadeau anniversaire quittent novembre et sont prévus en décembre. »
    static func message(line: BudgetLine, month: Int?, nextMonth: String?, currency: SupportedCurrency) -> String? {
        guard let month, let nextMonth else { return nil }
        let amount = line.amount.asAmount(for: currency)
        let current = Formatters.monthNameInText(for: month)
        return AppLocale.string(
            "Les \(amount) de \(line.name) quittent \(current) et sont prévus en \(nextMonth)."
        )
    }
}
