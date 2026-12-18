import SwiftUI

/// « Ce mois-ci » of the goal detail: what this month asks, whether it is pointed, the
/// pace in one sentence, and the page's single button. Shown only when one of them has
/// something to say.
struct GoalThisMonthCard: View {
    let month: SavingsGoalPlanMonth?
    /// « Vise X par mois pour finir en juin. Depuis août, tu mets Y par mois. »
    let sentence: String?
    let plan: PlanButton?
    let currency: SupportedCurrency
    /// Opens the month's budget, where the prévision is pointed; `nil` when it is not known.
    var onOpenMonth: (() -> Void)?

    /// The page's single button: « Planifier décembre à juin » when months ahead hold
    /// nothing, else « Ajuster mon plan ». The identifier names what it opens.
    struct PlanButton {
        let title: String
        let opensSimulator: Bool
        let explainsChoice: Bool
        let action: () -> Void
    }

    static func isRelevant(month: SavingsGoalPlanMonth?, sentence: String?, plan: PlanButton?) -> Bool {
        month != nil || sentence != nil || plan != nil
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SectionHeader(title: AppLocale.string("Ce mois-ci"))
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                if let month {
                    if let onOpenMonth {
                        Button(action: onOpenMonth) { monthRow(month, opens: true) }
                            .plainPressedButtonStyle()
                            .contentShape(Rectangle())
                            .accessibilityIdentifier("savingsGoalPlanMonthRow-\(month.year)-\(month.month)")
                    } else {
                        monthRow(month, opens: false)
                            .accessibilityIdentifier("savingsGoalPlanMonthRow-\(month.year)-\(month.month)")
                    }
                }
                if let sentence {
                    Text(sentence)
                        .font(PulpeTypography.subheadline)
                        .foregroundStyle(Color.textSecondary)
                        .monospacedDigit()
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(DesignTokens.Spacing.md)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.sunk, in: .rect(cornerRadius: DesignTokens.CornerRadius.card))
                        .sensitiveAmount()
                        .accessibilityIdentifier("savingsGoalRequiredPaceStat")
                }
                if let plan {
                    planButton(plan)
                }
            }
            // A lone month row keeps the row's own height, like the cards below it.
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .padding(.vertical, sentence == nil && plan == nil ? DesignTokens.Spacing.none : DesignTokens.Spacing.lg)
            .pulpeSurfaceCard()
        }
    }

    /// The month as the ledger draws it (V2 `Objectif`): the check, the month, when it was
    /// pointed, and what it puts aside.
    private func monthRow(_ month: SavingsGoalPlanMonth, opens: Bool) -> some View {
        let isPointed = month.lines.allSatisfy(\.isChecked)
        return PulpeListRow(
            title: Formatters.monthName(for: month.month),
            subtitle: subtitle(month, isPointed: isPointed),
            showsChevron: opens
        ) {
            MonthCheck(isPointed: isPointed)
        } trailing: {
            Text(month.plannedAmount.asAmount(for: currency))
                .monospacedDigit()
        }
        // The subtitle can name money too (« 120 pointés pour l'instant »).
        .sensitiveAmount()
        .accessibilityElement(children: .combine)
    }

    private func subtitle(_ month: SavingsGoalPlanMonth, isPointed: Bool) -> String {
        if isPointed {
            let checked = month.lines.compactMap { $0.checkedAt.flatMap(GoalHeroPresentation.parseTimestamp) }.max()
            let day = checked.map { Formatters.dateFormatter("dMMM").string(from: $0) }
            return day.map { AppLocale.string("Pointé le \($0)") } ?? AppLocale.string("Pointé")
        }
        guard month.confirmedAmount > 0 else { return AppLocale.string("Pas encore pointé dans ton budget") }
        let confirmed = month.confirmedAmount.asAmount(for: currency)
        return AppLocale.string("\(confirmed) pointés pour l'instant")
    }

    private func planButton(_ plan: PlanButton) -> some View {
        VStack(spacing: DesignTokens.Spacing.sm) {
            Button(plan.title, action: plan.action)
                .primaryButtonStyle()
                .accessibilityIdentifier(
                    plan.opensSimulator ? "savingsGoalAdjustPlanButton" : "savingsGoalPlanMissingMonthsButton"
                )
            if plan.explainsChoice {
                Text("Tu choisis le montant. Rien ne change avant que tu valides.")
                    .font(PulpeTypography.caption)
                    .foregroundStyle(Color.textSecondary)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
    }
}

/// The read-only check of « Ce mois-ci »: the ring of an unpointed row, the hand tick once
/// pointed. Pointing itself happens in the month's budget.
private struct MonthCheck: View {
    let isPointed: Bool

    var body: some View {
        ZStack {
            if isPointed {
                HandTick()
                    .handMarkStroke()
                    .frame(width: DesignTokens.HandMarks.tickSize, height: DesignTokens.HandMarks.tickSize)
            } else {
                Circle()
                    .strokeBorder(Color.pointRing, lineWidth: DesignTokens.Checkbox.ringWidth)
            }
        }
        .frame(width: DesignTokens.Checkbox.size, height: DesignTokens.Checkbox.size)
        .accessibilityHidden(true)
    }
}
