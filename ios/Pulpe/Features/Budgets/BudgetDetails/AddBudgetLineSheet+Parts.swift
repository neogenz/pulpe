import SwiftUI

/// The lower half of "Nouvelle prévision": "Quand ?", the impact, the optional pickers and the CTA.
/// Split out of the sheet to keep it under the feature's 350-LOC budget; the state it reads is
/// declared non-private on the sheet for this reason.
extension AddBudgetLineSheet {
    /// A month before the one in progress is closed: nothing new can be written into it.
    var isClosedMonth: Bool {
        let live = BudgetPeriodCalculator.periodForDate(Date(), payDayOfMonth: userSettingsStore.payDayOfMonth)
        return BudgetPeriodCalculator.comparePeriods(BudgetPeriod(month: anchorMonth, year: anchorYear), live) < 0
    }

    /// "Chaque mois" writes into the model, so it needs one and an open month. A withdrawal, planned
    /// from a goal or repaid next month, happens once: the model cannot carry its origin.
    var offersEveryMonth: Bool {
        Self.offersEveryMonth(
            hasModel: templateId != nil, isClosedMonth: isClosedMonth, kind: kind, origin: incomeOrigin
        )
    }

    static func offersEveryMonth(
        hasModel: Bool, isClosedMonth: Bool, kind: TransactionKind, origin: IncomeOrigin
    ) -> Bool {
        hasModel && !isClosedMonth
            && !isPlannedWithdrawal(kind: kind, origin: origin) && !isSavingsWithdrawal(kind: kind, origin: origin)
    }

    var amountCaption: String? {
        switch mode {
        case .spread: AppLocale.string("au total")
        case .everyMonth: AppLocale.string("par mois")
        case .once: nil
        }
    }

    /// What this month carries: the amount, or its share of the spread.
    private var monthShare: Decimal? { share(of: amount) }

    private func share(of total: Decimal?) -> Decimal? {
        guard let total, total > 0 else { return nil }
        guard isSpreadMode else { return total }
        return SpreadSplit.splitTotalPreserving(total: total, partCount: max(spreadCalculator.selectedCount, 1)).first
    }

    /// The month share in the account currency, which the ledger is in; `nil` until converted.
    private var monthShareInAccountCurrency: Decimal? {
        share(of: inputCurrency == userSettingsStore.currency ? amount : convertedAmount)
    }

    var whenSection: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            Text("Quand ?")
                .font(PulpeTypography.metricLabel)
                .foregroundStyle(Color.onSurfaceVariant)
                .padding(.horizontal, DesignTokens.Spacing.xs)
            SpreadModeToggle(selection: $mode, kind: kind, isEveryMonthDisabled: !offersEveryMonth)
            if isSpreadMode {
                spreadStepper
                    .transition(.revealBelowTrigger)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .animation(DesignTokens.Animation.smoothEaseOut, value: isSpreadMode)
    }

    private var spreadStepper: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            FormCard {
                let layout = dynamicTypeSize.rowLayout()
                layout {
                    Text("Sur combien de mois")
                        .font(PulpeTypography.rowTitleRegular)
                        .foregroundStyle(Color.textPrimary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    HStack {
                        stepButton(systemName: "minus", label: "Moins de mois", delta: -1)
                        Text("\(spreadMonthCount)")
                            .font(PulpeTypography.rowTitle.monospacedDigit())
                            .frame(minWidth: DesignTokens.TapTarget.minimum / 2)
                            .accessibilityIdentifier("spreadMonthCount")
                        stepButton(systemName: "plus", label: "Plus de mois", delta: 1)
                    }
                }
                .frame(minHeight: DesignTokens.ListRow.formRowHeight)
                if let share = monthShare {
                    FormRowDivider()
                    BudgetFormValueRow(
                        title: AppLocale.string("Soit par mois"),
                        value: share.asAmount(for: inputCurrency),
                        showsChevron: false
                    )
                    .sensitiveAmount()
                }
            }
            if let range = spreadRangeCaption {
                Text(range)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .padding(.horizontal, DesignTokens.Spacing.xs)
            }
        }
    }

    private func stepButton(systemName: String, label: LocalizedStringKey, delta: Int) -> some View {
        Button {
            spreadMonthCount = min(max(spreadMonthCount + delta, 2), SpreadCalculator.maxMonths)
        } label: {
            Image(systemName: systemName)
                .font(PulpeTypography.rowTitle)
                .foregroundStyle(Color.textPrimary)
                .frame(width: DesignTokens.TapTarget.minimum, height: DesignTokens.TapTarget.minimum)
                .background(Color.sunk, in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    private var spreadRangeCaption: String? {
        guard let first = spreadCalculator.selectedMonths.first, let last = spreadCalculator.selectedMonths.last else {
            return nil
        }
        return Self.spreadRangeCaption(
            from: Formatters.monthNameInText(for: first.month), to: Formatters.monthNameInText(for: last.month)
        )
    }

    static func spreadRangeCaption(from: String, to: String) -> String {
        ReportWording.elides(from)
            ? AppLocale.string("D'\(from) à \(to). Chaque mois reçoit sa part.")
            : AppLocale.string("De \(from) à \(to). Chaque mois reçoit sa part.")
    }

    @ViewBuilder
    var impactBlock: some View {
        if let ledger, let share = monthShareInAccountCurrency, !isPlannedWithdrawalMode, !isSavingsWithdrawalMode,
           let impact = MovementImpact.forecast(
               ledger: assetStore.informing(ledger, flagEnabled: featureFlags.isNetWorthEnabled),
               kind: kind, amount: share, accountId: accountId, assetId: linkedAssetId
           ) {
            ImpactBlock(
                title: impact.forecastTitle(month: anchorMonth, currency: userSettingsStore.currency), impact: impact,
                currency: userSettingsStore.currency,
                tone: .neutral,
                note: Self.spreadReservedNote(
                    share: share, isSpread: isSpreadMode, currency: userSettingsStore.currency
                ),
                separatedNote: assetStore.separatedAccountNote(
                    for: accountId, kind: kind, flagEnabled: featureFlags.isNetWorthEnabled
                )
            )
            .transition(.revealBelowTrigger)
        }
    }

    /// A spread sets each share aside for its month (V2 « Nouvelle prévision » lissée).
    static func spreadReservedNote(share: Decimal, isSpread: Bool, currency: SupportedCurrency) -> String? {
        guard isSpread else { return nil }
        let figure = share.asAmount(for: currency)
        return AppLocale.string("Ces \(figure) sont réservés : tu ne les dépenses pas ailleurs.")
    }

    private var showsAssetPicker: Bool {
        kind != .income && AssetPickerField.isShown(
            flagEnabled: featureFlags.isNetWorthEnabled,
            choices: assetStore.accountChoices(.counterpart(kind: kind, accountId: accountId, selectedId: assetId))
        )
    }

    /// Only the pickers that apply: a goal for a saving, an origin for an income.
    @ViewBuilder
    var detailsCard: some View {
        if Self.showsSavingsGoalPicker(kind: kind) || kind == .income || showsAssetPicker {
            FormCard {
                if Self.showsSavingsGoalPicker(kind: kind) {
                    SavingsGoalPickerField(
                        selection: $savingsGoalId,
                        budgetPeriod: Self.savingsGoalPeriod(
                            spreadMonths: isSpreadMode ? spreadCalculator.selectedMonths : [],
                            anchorMonth: anchorMonth,
                            anchorYear: anchorYear
                        ),
                        style: .row
                    )
                }
                if showsAssetPicker {
                    if Self.showsSavingsGoalPicker(kind: kind) { FormRowDivider() }
                    AssetPickerField(selection: $assetId, kind: kind, accountId: accountId)
                    ExpenseSuggestion(
                        kind: kind, savingsGoalId: savingsGoalId, amount: amount, counterpartId: assetId,
                        currency: inputCurrency, onConvert: { kind = .expense }
                    )
                }
                if kind == .income {
                    originPicker
                    if incomeOrigin == .asset {
                        FormRowDivider()
                        AssetPickerField(selection: $assetId, kind: .income, accountId: accountId)
                    }
                }
                if isPlannedWithdrawalMode {
                    FormRowDivider()
                    SavingsGoalPickerField(
                        selection: $sourceSavingsGoalId,
                        mode: .plannedWithdrawal,
                        budgetPeriod: BudgetPeriod(month: anchorMonth, year: anchorYear),
                        withdrawalAmount: convertedAmount,
                        style: .row
                    )
                    // The picker ends on its note, free text with no row height of its own.
                    .padding(.bottom, DesignTokens.Spacing.lg)
                }
            }
        }
    }

    private var ctaTitle: String {
        if isSavingsWithdrawalMode { return AppLocale.string("Continuer") }
        if isPlannedWithdrawalMode { return AppLocale.string("Planifier le retrait") }
        if isSpreadMode, let share = monthShare {
            return AppLocale.string("Réserver \(share.asAmount(for: inputCurrency)) par mois")
        }
        return AppLocale.string("Ajouter")
    }

    var addButton: some View {
        VStack(spacing: DesignTokens.Spacing.sm) {
            Button { Task { await submit() } } label: {
                Text(ctaTitle)
            }
            .disabled(!canSubmit)
            .primaryButtonStyle(isEnabled: canSubmit)
            .accessibilityIdentifier("addBudgetLineSubmit")

            if let hint = validationHint {
                Text(hint)
                    .font(PulpeTypography.caption)
                    .foregroundStyle(Color.onSurfaceVariant)
                    .transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
        .animation(DesignTokens.Animation.smoothEaseInOut, value: validationHint)
    }
}
