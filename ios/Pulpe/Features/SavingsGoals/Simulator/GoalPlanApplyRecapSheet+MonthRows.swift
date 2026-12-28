import SwiftUI

/// What the recap says of its months: the row titles and captions, the banner about those created
/// from the template, and the « Ton disponible de <mois> » card.
extension GoalPlanApplyRecapSheet {
    /// « Décembre 2026 », then the month alone until the year changes (« Janvier 2027 », « Février »).
    static func rowTitle(for index: Int, in changes: [SavingsPlanCalculator.SimulatedMonth]) -> String {
        let month = changes[index].month
        let name = Formatters.monthName(for: month.month)
        guard index == 0 || changes[index - 1].month.year != month.year else { return name }
        // `String(year)`: interpolating an `Int` would apply localized grouping.
        return "\(name) \(String(month.year))"
    }

    /// « cible franchie » on the month the plan reaches the target in, « échéance · 6'700 au
    /// total » on the deadline's.
    static func rowCaption(
        for change: SavingsPlanCalculator.SimulatedMonth,
        deadlineMonthId: Int?,
        attainedPeriod: BudgetPeriod?,
        currency: SupportedCurrency
    ) -> String? {
        if change.id == deadlineMonthId {
            return AppLocale.string("échéance · \(change.simulatedCumulative.asAmount(for: currency)) au total")
        }
        return change.month.period == attainedPeriod ? AppLocale.string("cible franchie") : nil
    }

    var missingBudgetBanner: String? {
        let missing = changes.filter { !$0.month.hasBudget }
        guard let first = missing.first?.month, let last = missing.last?.month else { return nil }
        let amounts = Set(missing.map(\.simulatedAmount))
        let amount = amounts.count == 1 ? amounts.first?.asAmount(for: currency) : nil
        let from = Formatters.monthName(for: first.month)
        guard missing.count > 1 else {
            if let amount, let goalName {
                return AppLocale.string(
                    "\(from) n'a pas de budget. Je le crée depuis ton Mois Type, avec \(amount) pour \(goalName)."
                )
            }
            return AppLocale.string("\(from) n'a pas de budget. Je le crée depuis ton Mois Type.")
        }
        let to = Formatters.monthNameInText(for: last.month)
        if let amount, let goalName {
            return AppLocale.string("""
                \(from) à \(to) n'ont pas de budget. Je les crée depuis ton Mois Type, \
                avec \(amount) pour \(goalName).
                """)
        }
        return AppLocale.string("\(from) à \(to) n'ont pas de budget. Je les crée depuis ton Mois Type.")
    }

    @ViewBuilder
    var impactCard: some View {
        let availability = GoalMonthAvailability(
            budgets: budgetListStore?.budgets ?? [],
            templateBalance: templateBalance
        )
        if let first = changes.firstWithAvailableStep(withdrawalDestinations),
           let before = availability.available(month: first.month.month, year: first.month.year) {
            let hasSameEffect = changes.count > 1 && Self.hasUniformAdjustment(changes, withdrawalDestinations)
            let after = before - first.availableStep(withdrawalDestinations)
            ImpactBlock(
                title: GoalMonthAvailability.title(month: first.month.month),
                impact: MovementImpact(before: before, after: after, lineBefore: nil, lineAfter: nil),
                currency: currency,
                tone: .neutral,
                note: Self.impactNote(
                    changes: changes,
                    until: hasSameEffect ? changes.last?.month.month : nil,
                    currentMonth: BudgetPeriodCalculator.periodForDate(
                        Date(), payDayOfMonth: userSettingsStore.payDayOfMonth
                    ).month
                ),
                noteHasAmount: false
            )
        }
    }

    /// « Même effet chaque mois jusqu'en juin. Novembre ne bouge pas. »: the second sentence
    /// when the plan leaves the current month untouched, so the reader knows this month is safe.
    static func impactNote(
        changes: [SavingsPlanCalculator.SimulatedMonth], until lastMonth: Int?, currentMonth: Int
    ) -> String? {
        let sameEffect = lastMonth.map {
            AppLocale.string("Même effet chaque mois jusqu'en \(Formatters.monthNameInText(for: $0)).")
        }
        let touchesCurrent = changes.contains { $0.month.state == .current }
        let untouched = touchesCurrent || changes.isEmpty
            ? nil
            : AppLocale.string("\(Formatters.monthName(for: currentMonth)) ne bouge pas.")
        let sentences = [sameEffect, untouched].compactMap(\.self)
        return sentences.isEmpty ? nil : sentences.joined(separator: " ")
    }
}

extension SavingsPlanCalculator.SimulatedMonth {
    /// What the change takes from the month's « disponible »: the savings it does not hold yet, and
    /// the income of a withdrawal that goes through the budget.
    func availableStep(_ destinations: GoalPlanWithdrawalDestinations = [:]) -> Decimal {
        // A negative amount is a withdrawal: the month keeps its savings forecast.
        let forecast = simulatedAmount < 0 ? month.plannedAmount : simulatedAmount
        let savings = max(forecast, month.confirmedAmount) - max(month.plannedAmount, month.confirmedAmount)
        let isIncome = (destinations[id] ?? month.planWithdrawalDestination) == .linkedIncome
        let income = isIncome ? max(0, -simulatedAmount) : 0
        return (savings + month.planLinkedWithdrawalAmount - income).rounded(2)
    }
}

extension [SavingsPlanCalculator.SimulatedMonth] {
    /// The month « Ton disponible de … » speaks for: the change leaves the disponible of those before it as it is.
    func firstWithAvailableStep(_ destinations: GoalPlanWithdrawalDestinations = [:]) -> Element? {
        first { $0.availableStep(destinations) != 0 }
    }
}
