import SwiftUI

/// The amount set for every open month of « Ajuster mon plan »: its caption, the quick amounts and the
/// « Ton disponible de <mois> » card for the first month whose disponible the plan moves.
extension GoalPlanSimulatorSheet {
    struct QuickAmount: Equatable {
        let amount: Decimal
        let isRequired: Bool
    }

    /// « 400 requis », what every open month holds today (500) when they all hold the same, then a
    /// firmer pace than either (700), as Android's `amountScale`. « Requis » is what « Répartir le
    /// reste » asks for: the server's `required` counts the month being lived even once it is pointed.
    static func quickAmounts(for progress: SavingsGoalProgress) -> [QuickAmount] {
        let editable = progress.months.filter { SavingsPlanCalculator.isContributivePlanMonth($0) }
        guard !editable.isEmpty else { return [] }

        let required = SavingsPlanCalculator.redistributeRemainingEffort(
            timeline: progress.months, targetAmount: progress.targetAmount, initialAmount: progress.initialAmount
        ).perRemainingMonth.rounded(0, .up)
        let planned = editable.map(SavingsPlanCalculator.currentPlanMovement)
        let highest = planned.max() ?? 0
        let current = planned.min() == highest ? highest : nil
        let firm = (max(required, highest) * 14 / 10 / 50).rounded(0, .up) * 50

        return Set([required, current, firm].compactMap(\.self)).filter { $0 > 0 }.sorted()
            .map { QuickAmount(amount: $0, isRequired: $0 == required) }
    }

    var globalAmountLabel: String {
        Self.globalAmountLabel(months: viewModel.draft.months.map(\.month))
    }

    /// « de décembre à février » only when every month in between is open too: a frozen month
    /// inside the range is not covered by the amount, so the generic wording stays honest.
    static func globalAmountLabel(months: [SavingsGoalPlanMonth]) -> String {
        let openIndices = months.indices.filter { SavingsPlanCalculator.isContributivePlanMonth(months[$0]) }
        guard let first = openIndices.first, let last = openIndices.last,
              openIndices.count > 1, last - first + 1 == openIndices.count else {
            return AppLocale.string("Chaque mois, je mets")
        }
        let from = Formatters.monthNameInText(for: months[first].month)
        let to = Formatters.monthNameInText(for: months[last].month)
        return ReportWording.elides(from)
            ? AppLocale.string("Chaque mois, d'\(from) à \(to), je mets")
            : AppLocale.string("Chaque mois, de \(from) à \(to), je mets")
    }

    @ViewBuilder
    var quickAmountChips: some View {
        let amounts = Self.quickAmounts(for: progress)
        if !amounts.isEmpty {
            ChipFlowLayout {
                ForEach(amounts, id: \.amount) { quick in
                    let amount = quick.amount
                    Button {
                        viewModel.setGlobalAmount(amount)
                    } label: {
                        PulpeChip(
                            label: amount.asAmount(for: currency),
                            style: viewModel.globalAmount == amount ? .selected : .outlined
                        ) {
                            if quick.isRequired {
                                Text("requis")
                                    .font(PulpeTypography.labelMedium)
                                    .foregroundStyle(Color.textSecondary)
                            }
                        }
                    }
                    .plainPressedButtonStyle()
                    .accessibilityAddTraits(viewModel.globalAmount == amount ? .isSelected : [])
                    .sensitiveAmount()
                }
            }
        }
    }

    @ViewBuilder
    var impactCard: some View {
        let changes = viewModel.planChanges
        let availability = GoalMonthAvailability(
            budgets: budgetListStore?.budgets ?? [],
            templateBalance: templateBalance
        )
        if let first = changes.firstWithAvailableStep(),
           let before = availability.available(month: first.month.month, year: first.month.year) {
            let step = first.availableStep()
            ImpactBlock(
                title: GoalMonthAvailability.title(month: first.month.month),
                impact: MovementImpact(before: before, after: before - step, lineBefore: nil, lineAfter: nil),
                currency: currency,
                tone: .neutral,
                note: impactNote(step: step, changes: changes)
            )
        }
    }

    private func impactNote(step: Decimal, changes: [SavingsPlanCalculator.SimulatedMonth]) -> String? {
        guard step > 0, changes.count > 1, let last = changes.last?.month,
              GoalPlanApplyRecapSheet.hasUniformAdjustment(changes) else { return nil }
        let amount = step.asAmount(for: currency)
        let until = Formatters.monthNameInText(for: last.month)
        return AppLocale.string("Puis \(amount) de moins chaque mois jusqu'en \(until).")
    }
}
