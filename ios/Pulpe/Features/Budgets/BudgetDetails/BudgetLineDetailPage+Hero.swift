import SwiftUI

/// V2 `Enveloppe` hero, straight on the page: what went through the line over what was
/// planned, the bar, then one sentence. An overrun reads in the ocre and offers to take it
/// back elsewhere.
struct BudgetLineHero: View {
    let line: BudgetLine
    let consumption: BudgetFormulas.Consumption
    let currency: SupportedCurrency
    /// The separated account the prévision is filed under: its overrun never reaches the disponible.
    var separatedAccountName: String?
    let onCatchUp: () -> Void

    var body: some View {
        let isOverrun = line.kind == .expense && consumption.isOverBudget
        let progress = CGFloat(min(max(consumption.percentage / 100, 0), 1))
        // Nothing went through yet: the figure is what was planned, marked like the month's (V2 `Reporter`).
        let isUntouched = consumption.allocated == 0

        VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                HeroAmount(
                    amount: isUntouched ? line.amount : consumption.allocated,
                    currency: currency,
                    isHighlighted: isUntouched,
                    size: .compact,
                    accessibilityIdentifier: "budgetLineDetailHeroAmount"
                )

                Text(
                    isUntouched
                        ? Self.untouchedCaption(kind: line.kind)
                        : plannedCaption(kind: line.kind, planned: line.amount.asAmount(for: currency))
                )
                    .font(PulpeTypography.labelMedium)
                    .foregroundStyle(Color.textSecondary)
                    .monospacedDigit()
                    .sensitiveAmount()
            }

            ZStack(alignment: .leading) {
                Capsule().fill(Color.sunk)
                ProgressBarShape(progress: progress)
                    .fill(Self.gaugeFill(isOverrun: isOverrun))
            }
            .frame(height: DesignTokens.ProgressBar.thickHeight)
            .accessibilityHidden(true)

            if !isUntouched {
                statusSentence(isOverrun: isOverrun)
            }

            if isOverrun, separatedAccountName == nil {
                Button { onCatchUp() } label: {
                    Text("Rattraper sur une autre prévision")
                        .frame(maxWidth: .infinity)
                }
                .secondaryButtonStyle(size: .small)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func plannedCaption(kind: TransactionKind, planned: String) -> String {
        switch kind {
        case .expense: AppLocale.string("dépensés sur \(planned) prévus")
        case .income: AppLocale.string("reçus sur \(planned) prévus")
        case .saving: AppLocale.string("épargnés sur \(planned) prévus")
        }
    }

    /// Ink like the month's rows: ochre says « dépassé » and nothing else.
    static func gaugeFill(isOverrun: Bool) -> Color {
        isOverrun ? .financialOverBudget : .textPrimary
    }

    static func untouchedCaption(kind: TransactionKind) -> String {
        switch kind {
        case .expense: AppLocale.string("prévus · rien de dépensé")
        case .income: AppLocale.string("prévus · rien de reçu")
        case .saving: AppLocale.string("prévus · rien d’épargné")
        }
    }

    /// « Ces 500 sortent de Chantier Dupont. »
    static func separatedOverrunSentence(over: String, account: String) -> String {
        AppLocale.string("Ces \(over) sortent de \(account).")
    }

    @ViewBuilder
    private func statusSentence(isOverrun: Bool) -> some View {
        let left = line.amount - consumption.allocated
        if isOverrun {
            let over = (-left).asAmount(for: currency)
            (Text("\(over) au-delà du prévu.").bold().foregroundStyle(Color.financialOverBudget)
                + Text(verbatim: " ")
                + (separatedAccountName.map {
                    Text(verbatim: Self.separatedOverrunSentence(over: over, account: $0))
                } ?? Text("Ils sortent de ton disponible.")))
                .font(PulpeTypography.subheadline)
                .foregroundStyle(Color.textPrimary)
                .monospacedDigit()
                .sensitiveAmount()
        } else if left > 0 {
            Text("Reste \(left.asAmount(for: currency))")
                .font(PulpeTypography.subheadline)
                .foregroundStyle(Color.textSecondary)
                .monospacedDigit()
                .sensitiveAmount()
        }
    }
}

#Preview {
    BudgetLineHero(
        line: BudgetLine(
            id: "courses", budgetId: "b", templateLineId: nil, savingsGoalId: nil, name: "Courses",
            amount: 600, kind: .expense, recurrence: .fixed, isManuallyAdjusted: false,
            checkedAt: nil, createdAt: Date(), updatedAt: Date()
        ),
        consumption: BudgetFormulas.Consumption(allocated: 664.20, available: -64.20, percentage: 110.7),
        currency: .chf,
        onCatchUp: {}
    )
    .padding()
    .background(Color.appBackground)
}
