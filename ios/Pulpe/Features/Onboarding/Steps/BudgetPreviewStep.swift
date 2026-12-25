import SwiftUI

/// Final onboarding step (V2 « Onboarding · Aperçu » and « À combler »): the month's hero with
/// « chaque mois » written over it, a title with the first name, then one row per block (Revenus,
/// Charges fixes, Épargne prévue) that leads back to its step. A short month says what to lower.
struct BudgetPreviewStep: View {
    @Bindable var state: OnboardingState

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var isRevealed = false

    private var emotionState: BudgetFormulas.EmotionState { state.emotionState }
    private var isDeficit: Bool { emotionState == .deficit }

    /// Light haptic for a deficit (acknowledgement without celebration), success otherwise.
    private var feedback: SensoryFeedback {
        isDeficit ? .impact(weight: .light) : .success
    }

    /// Stable analytics string, decoupled from the enum so a rename can't silently break funnels.
    private var analyticsHealthState: String {
        switch emotionState {
        case .comfortable: "comfortable"
        case .tight: "tight"
        case .deficit: "deficit"
        }
    }

    var body: some View {
        OnboardingStepView(
            step: .budgetPreview,
            state: state,
            canProceed: true,
            showsCardTitle: false,
            onNext: { state.nextStep() },
            zone: { OnboardingBudgetZone(state: state, note: AppLocale.string("chaque mois")) },
            content: {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xl) {
                    Text(title)
                        .font(PulpeTypography.entryTitle)
                        .titleLineHeight(DesignTokens.TitleLineHeight.question)
                        .foregroundStyle(Color.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, DesignTokens.Spacing.xs)
                        .accessibilityAddTraits(.isHeader)
                    if isDeficit { deficitBanner }
                    VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
                        rows
                        if !isDeficit {
                            Text("Ces montants deviennent ton modèle : chaque nouveau mois repart de là.")
                                .font(PulpeTypography.captionRegular)
                                .foregroundStyle(Color.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                                .padding(.horizontal, DesignTokens.Spacing.xs)
                        }
                    }
                }
            }
        )
        // The health state lives in the hero, its label and the copy, never in a tinted background.
        .trackScreen("Onboarding_BudgetPreview", properties: ["health_state": analyticsHealthState])
        .sensoryFeedback(feedback, trigger: isRevealed)
        .task { isRevealed = true }
    }

    private var rows: some View {
        FormCard {
            breakdownRow(
                step: .income,
                kind: .income,
                title: AppLocale.string("Revenus"),
                names: [AppLocale.string("Salaire")] + names(of: .income),
                amount: state.totalIncome.asSignedAmount(for: .income, in: state.currency)
            )
            if state.totalCharges > 0 {
                FormRowDivider()
                breakdownRow(
                    step: .charges,
                    kind: .expense,
                    title: AppLocale.string("Charges fixes"),
                    names: state.fixedChargeLines.map(\.label) + names(of: .expense),
                    amount: state.totalCharges.asAmount(for: state.currency)
                )
            }
            if state.totalSavings > 0 {
                FormRowDivider()
                breakdownRow(
                    step: .savings,
                    kind: .saving,
                    title: AppLocale.string("Épargne prévue"),
                    names: names(of: .saving),
                    amount: state.totalSavings.asAmount(for: state.currency)
                )
            }
        }
    }

    /// Confirm (comfortable), acknowledge (tight) or face the gap (deficit), with the first name
    /// when known.
    private var title: String {
        let name = FirstNameResolver.normalized(state.firstName)
        switch emotionState {
        case .comfortable:
            return name.map { AppLocale.string("Ton budget respire, \($0).") }
                ?? AppLocale.string("Ton budget respire.")
        case .tight:
            return name.map { AppLocale.string("Ton budget tient debout, \($0).") }
                ?? AppLocale.string("Ton budget tient debout.")
        case .deficit:
            return name.map { AppLocale.string("Tu vois où tu en es, \($0).") }
                ?? AppLocale.string("Tu vois où tu en es.")
        }
    }

    /// Charges alone past the income cannot be fixed by saving less: the charges are what to fix.
    private var chargesExceedIncome: Bool { state.totalCharges > state.totalIncome }

    /// What lowering the block by the shortfall does, and the way back to that block.
    private var deficitBanner: some View {
        let gap = state.availableToSpend.magnitude.asAmount(for: state.currency)
        let fixesCharges = chargesExceedIncome
        // Drawn like an `InfoBanner`, which merges its content for VoiceOver and so cannot hold
        // the button that leads back to the block to fix.
        return HStack(alignment: .top, spacing: DesignTokens.Spacing.compactGap) {
            Image(systemName: "exclamationmark.circle")
                .font(.system(size: DesignTokens.Control.bannerGlyph, weight: .regular))
                .foregroundStyle(Color.financialOverBudget)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                Text(
                    fixesCharges
                        ? AppLocale.string("""
                            Tes charges dépassent tes revenus. Les baisser de \(gap) suffit à tout faire tenir.
                            """)
                        : AppLocale.string("""
                            Ton épargne prévue dépasse ce qui reste après tes charges. \
                            La baisser de \(gap) suffit à tout faire tenir.
                            """)
                )
                .font(PulpeTypography.bannerText)
                .foregroundStyle(Color.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
                Button(fixesCharges ? AppLocale.string("Revoir mes charges") : AppLocale.string("Revoir mon épargne")) {
                    state.jumpToStepForEdit(fixesCharges ? .charges : .savings)
                }
                .secondaryButtonStyle(size: .small)
                .fixedSize(horizontal: !dynamicTypeSize.isAccessibilitySize, vertical: true)
                .accessibilityIdentifier("onboardingReviewDeficitButton")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, DesignTokens.Spacing.lg - DesignTokens.BorderWidth.thick)
        .padding(.vertical, DesignTokens.Spacing.md)
        .background(Color.overWash, in: .rect(cornerRadius: DesignTokens.CornerRadius.inset))
    }

    // MARK: - Rows

    private func names(of kind: TransactionKind) -> [String] {
        state.customTransactions.filter { $0.type == kind }.map(\.name)
    }

    private func breakdownRow(
        step: OnboardingStep,
        kind: TransactionKind,
        title: String,
        names: [String],
        amount: String
    ) -> some View {
        let layout = dynamicTypeSize.rowLayout()
        return Button { state.jumpToStepForEdit(step) } label: {
            HStack(spacing: DesignTokens.Spacing.md) {
                RowIcon(systemName: kind.icon, tint: kind.color)
                layout {
                    VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                        Text(title)
                            .font(PulpeTypography.rowTitle)
                            .foregroundStyle(Color.textPrimary)
                        if let summary = Self.summary(of: names) {
                            Text(summary)
                                .font(PulpeTypography.captionRegular)
                                .foregroundStyle(Color.textSecondary)
                                .lineLimit(dynamicTypeSize.rowLineLimit)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Text(amount)
                        .font(PulpeTypography.rowAmount)
                        .foregroundStyle(Color.textPrimary)
                        .lineLimit(1)
                        .minimumScaleFactor(DesignTokens.TextScale.floor)
                        .layoutPriority(1)
                }
                RowChevron()
            }
            .frame(minHeight: DesignTokens.ListRow.minHeight)
            .contentShape(Rectangle())
        }
        .plainPressedButtonStyle()
        .accessibilityLabel("\(title), \(amount). Toucher pour modifier.")
    }

    /// « 3e pilier, Épargne », then from three names the first and how many others: « Loyer et 4 autres ».
    static func summary(of names: [String]) -> String? {
        guard let first = names.first else { return nil }
        return names.count <= 2
            ? names.joined(separator: ", ")
            : AppLocale.string("\(first) et \(names.count - 1) autres")
    }
}

#Preview("Comfortable") {
    BudgetPreviewStep(state: {
        let state = OnboardingState()
        state.firstName = "Marie"
        state.monthlyIncome = 6000
        state.housingCosts = 1500
        state.healthInsurance = 350
        state.phonePlan = 50
        return state
    }())
}

#Preview("Deficit") {
    BudgetPreviewStep(state: {
        let state = OnboardingState()
        state.firstName = "Marie"
        state.monthlyIncome = 2500
        state.housingCosts = 1900
        state.healthInsurance = 450
        state.leasingCredit = 400
        return state
    }())
}
