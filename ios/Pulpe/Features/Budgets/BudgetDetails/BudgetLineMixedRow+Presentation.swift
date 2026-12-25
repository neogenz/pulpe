import SwiftUI

// MARK: - What the row says (V2 `row`)

/// The account of Mon patrimoine a prévision moves money to or from, named on its row: « Versée sur · Pilier 3a ».
struct BudgetLineCounterpart: Equatable {
    let label: String
    let name: String

    var text: String { "\(label) · \(name)" }

    /// `nil` without a linked account found, and for a line tied to a goal: the goal fills the row's fact.
    static func of(line: BudgetLine, assetsById: [String: Asset], locale: Locale = AppLocale.currentUILocale) -> Self? {
        guard line.savingsGoalId == nil, line.savingsGoalSource == nil,
              let asset = line.assetId.flatMap({ assetsById[$0] }) else { return nil }
        if line.kind == .income {
            return Self(label: AppLocale.string("netWorth.link.drawnFrom", locale: locale), name: asset.name)
        }
        let label = asset.direction == .owe
            ? AppLocale.string("Dette remboursée", locale: locale)
            : AppLocale.string("Versée sur", locale: locale)
        return Self(label: label, name: asset.name)
    }
}

/// One fact under the name, the figure on the right, and a thin bar for a prévision that is
/// being consumed. Pure, so the rules read without standing a view up.
struct BudgetLineRowPresentation: Equatable {
    let subtitle: String
    /// « Reste 58 » hides with the amounts, « Chaque mois » stays readable.
    let subtitleHasAmount: Bool
    /// The subtitle states an overrun: it reads in the ocre, and so does the bar.
    let isOver: Bool
    /// Share of the prévision already consumed, `nil` when nothing was spent on it yet.
    let progress: Double?
    /// An expense keeps its forecast, an income or a saving shows max(planned, received); an
    /// income keeps its `+`.
    let amount: String
    /// The same figure with its currency, for VoiceOver.
    let spokenAmount: String

    init(
        line: BudgetLine,
        consumption: BudgetFormulas.Consumption,
        savingsGoalName: String?,
        currency: SupportedCurrency
    ) {
        let allocated = consumption.allocated
        // An overspent expense keeps its forecast on the right; its subtitle says by how much (V2 board).
        let figure = line.kind == .expense ? line.amount : max(line.amount, allocated)
        let shown = figure.asAmount(for: currency)
        amount = line.kind == .income ? "+\(shown)" : shown
        spokenAmount = figure.asCurrency(currency)

        // ponytail: a prévision "se consomme" once a movement lands on it; no field says it
        // before that, so a fixed line with nothing spent reads as its rhythm.
        if line.kind == .expense, consumption.isOverBudget {
            isOver = true
            subtitleHasAmount = true
            progress = 1
            subtitle = AppLocale.string("\((allocated - line.amount).asAmount(for: currency)) au-delà du prévu")
            return
        }
        isOver = false
        if line.kind == .expense, allocated > 0, line.amount > 0 {
            progress = min(Double(truncating: (allocated / line.amount) as NSDecimalNumber), 1)
            subtitleHasAmount = true
            subtitle = AppLocale.string("Reste \(consumption.available.asAmount(for: currency))")
            return
        }
        progress = nil
        subtitleHasAmount = false
        // The tick says it is pointed (V2 `Budget-mois`); VoiceOver says it in the row's label.
        subtitle = Self.fact(for: line, savingsGoalName: savingsGoalName)
    }

    /// The one thing worth knowing about a line nobody has spent on: where it comes from,
    /// else how often it comes back.
    static func fact(for line: BudgetLine, savingsGoalName: String?) -> String {
        if line.isSpread { return PendingWording.spread }
        if savingsGoalName != nil { return AppLocale.string("Objectif") }
        if line.isSavingsWithdrawalIncome { return AppLocale.string("Pris sur ton épargne") }
        if let source = line.savingsGoalSource { return source.label }
        return line.recurrence.label
    }
}
