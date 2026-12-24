import SwiftUI

/// What the transfer sheet opens on: a new transfer out of an account, or a stored one.
enum TransferTarget: Identifiable {
    case new(fromId: String)
    case edit(AssetTransfer)

    var id: String {
        switch self {
        case .new(let fromId): "new-\(fromId)"
        case .edit(let transfer): "edit-\(transfer.id)"
        }
    }
}

/// Notes, edits or removes a transfer between two of my accounts, or edits the amount of a
/// « Création de … » line (PUL-393). The lists, the hints and the effect come from the shared
/// twins through `TransferFormDraft`; this view only lays them out.
struct TransferFormSheet: View {
    @Environment(AssetStore.self) private var store
    @Environment(BudgetListStore.self) private var budgetListStore
    @Environment(UserSettingsStore.self) private var userSettingsStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var draft: TransferFormDraft
    @State private var amountText: String
    @State private var errorMessage: String?
    @State private var isConfirmingDelete = false
    @State private var now = Date()
    @State private var targetLedger: MonthLedger?
    @State private var loadedBudgetId: String?
    @State private var convertedAmount: Decimal?
    @State private var hasConversionFailed = false
    @State private var isSubmitting = false
    @FocusState private var focus: Field?

    private enum Field: Hashable {
        case amount
        case description
    }

    private struct FxTaskKey: Equatable {
        let isCrossSide: Bool
        let amount: Decimal?
        let currency: SupportedCurrency
        let baseCurrency: SupportedCurrency
    }

    init(target: TransferTarget, accounts: [Asset]) {
        let draft: TransferFormDraft
        switch target {
        case .new(let fromId): draft = TransferFormDraft(from: fromId, accounts: accounts, now: Date())
        case .edit(let transfer): draft = TransferFormDraft(editing: transfer)
        }
        _draft = State(initialValue: draft)
        _amountText = State(initialValue: draft.amount.map { "\($0)" } ?? "")
    }

    private var accounts: [Asset] { store.netWorth?.assets ?? [] }
    private var baseCurrency: SupportedCurrency { store.totals?.baseCurrency ?? .chf }
    private var isCrossSide: Bool { draft.isCrossSide(accounts: accounts) }
    private var needsFx: Bool { isCrossSide && currency != baseCurrency }

    private var currency: SupportedCurrency {
        accounts.first { $0.id == (draft.fromId ?? draft.toId) }?.currency ?? baseCurrency
    }

    private var targetBudgetId: String? {
        guard isCrossSide else { return nil }
        return draft.targetBudgetId(in: budgetListStore.budgets, payDayOfMonth: userSettingsStore.payDayOfMonth)
    }

    private var targetMonthLabel: String {
        draft.targetMonthLabel(payDayOfMonth: userSettingsStore.payDayOfMonth)
    }

    private var isMissingBudget: Bool {
        isCrossSide && budgetListStore.hasLoadedOnce && targetBudgetId == nil
    }

    /// Without the budget list the target month is unknown, so the button stays greyed out.
    private var hasBudgetListFailed: Bool {
        isCrossSide && !budgetListStore.hasLoadedOnce && budgetListStore.error != nil
    }

    private var crossSideBaseAmount: Decimal? {
        guard let amount = draft.amount, amount > 0 else { return nil }
        return needsFx ? convertedAmount : amount
    }

    private var canSubmit: Bool {
        draft.canSubmit(
            accounts: accounts,
            now: now,
            targetBudgetId: targetBudgetId,
            needsFx: needsFx,
            convertedAmount: convertedAmount,
            hasFxError: hasConversionFailed
        ) && !store.isSaving && !isSubmitting
    }

    private var effect: MovementImpact? {
        if isCrossSide {
            guard let targetLedger, loadedBudgetId == targetBudgetId, let baseAmount = crossSideBaseAmount else {
                return nil
            }
            return draft.crossSideEffect(
                accounts: accounts,
                ledger: store.informing(targetLedger, flagEnabled: true),
                baseAmount: baseAmount,
                now: now
            )
        }
        return MovementImpact(effect: store.transferEffect(before: draft.storedItem, after: draft.item(now: now)))
    }

    var body: some View {
        SheetFormContainer(
            title: draft.title(),
            isLoading: isSubmitting,
            focus: $focus,
            focusOrder: isCrossSide ? [.amount, .description] : [.amount]
        ) {
            // A creation line is not a bank transfer: nothing to say about money leaving.
            if !draft.isCreationLine {
                Text("Note un virement déjà fait à ta banque. Je n'envoie pas d'argent.")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, DesignTokens.Spacing.xs)
                    .accessibilityIdentifier("transferSubtitle")
            }
            HeroAmountField(
                amount: $draft.amount,
                amountText: $amountText,
                focus: $focus,
                field: .amount,
                hint: AppLocale.string("Montant"),
                currency: currency
            )
            FormCard {
                TransactionDateSelector(
                    date: $draft.day, currency: currency, style: .row, range: TransferFormDraft.dayRange(now: now)
                )
                .disabled(draft.isCreationLine)
                FormRowDivider()
                accountRows
            }
            if let hint = draft.toHint(accounts: accounts) {
                Text(hint)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, DesignTokens.Spacing.xs)
            }
            if isCrossSide {
                crossSideFields
            }
            if let effect {
                ImpactBlock(
                    title: effect.title(currency: baseCurrency),
                    impact: effect,
                    currency: baseCurrency,
                    eyebrow: isCrossSide ? AppLocale.string("Budget · \(targetMonthLabel)") : nil,
                    countedAsNote: draft.countedAsNote(accounts: accounts)
                )
            }
            if let errorMessage {
                ErrorBanner(message: errorMessage) { self.errorMessage = nil }
            }
            submitButton
            if draft.isEditing { deleteButton }
        }
        .sheet(isPresented: $isConfirmingDelete) { deletionSheet }
        .task(id: isCrossSide) {
            guard isCrossSide else { return }
            await budgetListStore.loadIfNeeded()
        }
        .task(id: targetBudgetId) {
            await loadTargetBudgetDetails()
        }
        .task(id: FxTaskKey(
            isCrossSide: isCrossSide, amount: draft.amount, currency: currency, baseCurrency: baseCurrency
        )) {
            await refreshCrossSideConversion()
        }
    }
}

private extension TransferFormSheet {
    // MARK: - Cross-side fields

    @ViewBuilder
    var crossSideFields: some View {
        if draft.isBudgetToSeparated(accounts: accounts) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                Text("Compté comme")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .padding(.horizontal, DesignTokens.Spacing.xs)
                Picker(AppLocale.string("Compté comme"), selection: $draft.crossSideKind) {
                    Text(TransactionKind.saving.label).tag(TransactionKind.saving)
                    Text(TransactionKind.expense.label).tag(TransactionKind.expense)
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("transferCrossSideKind")
            }
        }
        FormCard {
            FormTextField(
                hint: AppLocale.string("Description"),
                text: Binding(
                    get: { draft.resolvedDescription(accounts: accounts) },
                    set: { draft.customDescription = TransferFormDraft.cappedDescription($0) }
                ),
                label: AppLocale.string("Description"),
                accessibilityLabel: AppLocale.string("Description"),
                focusBinding: $focus,
                field: .description,
                style: .row
            )
        }
        if isMissingBudget {
            Text(AppLocale.string(
                "Aucun budget pour \(targetMonthLabel). Crée d'abord ce budget pour noter ce virement."
            ))
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.errorPrimary)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, DesignTokens.Spacing.xs)
                .accessibilityIdentifier("transferMissingBudgetError")
        }
        if hasBudgetListFailed {
            HStack(spacing: DesignTokens.Spacing.sm) {
                Text("Impossible de charger tes budgets pour le moment.")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.errorPrimary)
                Spacer(minLength: 0)
                Button("Réessayer") {
                    Task { await budgetListStore.forceRefresh() }
                }
                .textLinkButtonStyle()
            }
            .padding(.horizontal, DesignTokens.Spacing.xs)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("transferBudgetListError")
        }
        if hasConversionFailed {
            Text(AppLocale.string(
                "Taux \(currency.rawValue) → \(baseCurrency.rawValue) indisponible pour le moment."
            ))
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.errorPrimary)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, DesignTokens.Spacing.xs)
                .accessibilityIdentifier("transferFxError")
        }
    }

    // MARK: - Fields

    @ViewBuilder
    var accountRows: some View {
        if draft.locksAccounts {
            readOnlyRow(title: AppLocale.string("De"), id: draft.stored?.fromAssetId)
            FormRowDivider()
            readOnlyRow(title: AppLocale.string("Vers"), id: draft.stored?.toAssetId)
        } else {
            AccountPickerField(
                selection: Binding(
                    get: { draft.fromId },
                    set: { draft.selectFrom($0, accounts: accounts) }
                ),
                title: AppLocale.string("De"),
                style: .row,
                request: draft.fromRequest,
                noneTitle: nil
            )
            .frame(minHeight: DesignTokens.ListRow.minHeight)
            // Drawn above « Vers », which comes later in the stack and would otherwise cover the button's lower half.
            FormRowDivider()
                // In the middle it would sit on a name that takes several lines.
                .overlay(alignment: dynamicTypeSize.isAccessibilitySize ? .trailing : .center) { swapButton }
                .zIndex(1)
            AccountPickerField(
                selection: Binding(get: { draft.toId }, set: { draft.selectTo($0) }),
                title: AppLocale.string("Vers"),
                style: .row,
                request: draft.toRequest,
                noneTitle: nil,
                emptyTitle: AppLocale.string("Aucun compte possible")
            )
            .frame(minHeight: DesignTokens.ListRow.minHeight)
        }
    }

    /// Sits on the hairline between « De » and « Vers »: an overlay keeps its 44pt tap area out of the layout.
    var swapButton: some View {
        let isEnabled = draft.canSwap(accounts: accounts) && !store.isSaving && !isSubmitting
        return Button {
            draft.swapAccounts(accounts: accounts)
        } label: {
            Image(systemName: "arrow.up.arrow.down")
                .font(PulpeTypography.metricMini)
                .foregroundStyle(Color.pulpePrimary)
                .padding(DesignTokens.Spacing.sm)
                .background(Color.surface, in: .circle)
                .overlay { Circle().strokeBorder(Color.outlineVariant, lineWidth: DesignTokens.BorderWidth.thin) }
        }
        .iconButtonStyle()
        .disabled(!isEnabled)
        .opacity(isEnabled ? 1 : DesignTokens.Opacity.disabled)
        .accessibilityLabel(AppLocale.string("Inverser De et Vers"))
        .accessibilityIdentifier("transferSwapAccounts")
    }

    /// An account that cannot change: a creation line's, or the one a deleted account left behind.
    func readOnlyRow(title: String, id: String?) -> some View {
        let layout = dynamicTypeSize.rowLayout()
        return layout {
            Text(title)
                .font(PulpeTypography.listRowTitle)
                .foregroundStyle(Color.textPrimary)
            Text(accounts.first { $0.id == id }?.name ?? AppLocale.string("Compte supprimé"))
                .foregroundStyle(Color.onSurfaceVariant)
                .lineLimit(dynamicTypeSize.rowLineLimit)
                .frame(maxWidth: .infinity, alignment: dynamicTypeSize.rowValueAlignment)
        }
        .frame(minHeight: DesignTokens.ListRow.minHeight)
        .accessibilityElement(children: .combine)
    }

    var submitButton: some View {
        Button {
            Task { await submit() }
        } label: {
            Text(draft.submitTitle())
        }
        .disabled(!canSubmit)
        .primaryButtonStyle(isEnabled: canSubmit)
        .accessibilityIdentifier("transferFormSubmit")
    }

    var deleteButton: some View {
        Button(draft.deleteTitle()) { isConfirmingDelete = true }
            .destructiveButtonStyle()
            .accessibilityIdentifier("transferFormDelete")
    }

    var deletionSheet: some View {
        let removal = MovementImpact(effect: store.transferEffect(before: draft.storedItem, after: nil))
            ?? MovementImpact(available: MovementEffect.Available(before: 0, after: 0, delta: 0))
        return ImpactConfirmSheet(
            title: draft.deleteQuestion(),
            impact: .init(title: removal.title(currency: baseCurrency), figures: removal),
            currency: baseCurrency,
            isDestructive: true,
            primary: .init(title: draft.deleteTitle(), accessibilityIdentifier: "transferDeleteConfirm") {
                Task { await delete() }
            }
        )
    }

    // MARK: - Logic

    func loadTargetBudgetDetails() async {
        guard let budgetId = targetBudgetId else {
            targetLedger = nil
            loadedBudgetId = nil
            return
        }
        if let cached = BudgetDetailCache.shared.get(budgetId: budgetId) {
            targetLedger = MonthLedger(
                lines: cached.budgetLines,
                transactions: cached.transactions,
                rollover: cached.budget.rollover ?? 0,
                sides: LedgerSides(sections: cached.separatedAccounts)
            )
            loadedBudgetId = budgetId
            return
        }
        do {
            let details = try await BudgetService.shared.getBudgetWithDetails(id: budgetId)
            try Task.checkCancellation()
            let sections = details.separatedAccounts ?? []
            BudgetDetailCache.shared.store(
                budgetId: budgetId,
                budget: details.budget,
                budgetLines: details.budgetLines,
                transactions: details.transactions,
                separatedAccounts: sections
            )
            targetLedger = MonthLedger(
                lines: details.budgetLines,
                transactions: details.transactions,
                rollover: details.budget.rollover ?? 0,
                sides: LedgerSides(sections: sections)
            )
            loadedBudgetId = budgetId
        } catch where error.isCancellationOrURLCancellation {
            // Superseded by another month selection.
        } catch {
            targetLedger = nil
            loadedBudgetId = nil
        }
    }

    func refreshCrossSideConversion() async {
        guard needsFx, let amount = draft.amount, amount > 0 else {
            convertedAmount = nil
            hasConversionFailed = false
            return
        }
        do {
            let conversion = try await CurrencyConversionService.shared.convert(
                amount: amount,
                from: currency,
                to: baseCurrency
            )
            try Task.checkCancellation()
            convertedAmount = conversion?.convertedAmount ?? amount
            hasConversionFailed = false
        } catch where error.isCancellationOrURLCancellation {
            // Superseded by newer input.
        } catch {
            convertedAmount = nil
            hasConversionFailed = true
        }
    }

    func submit() async {
        guard canSubmit else { return }
        errorMessage = nil
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            if let stored = draft.stored {
                if let body = draft.updateBody(now: now) { try await store.updateTransfer(id: stored.id, body) }
            } else if isCrossSide {
                guard let budgetId = targetBudgetId, let amount = draft.amount else { return }
                let conversion: CurrencyConversion? = if needsFx {
                    try await CurrencyConversionService.shared.convert(
                        amount: amount,
                        from: currency,
                        to: baseCurrency
                    )
                } else {
                    nil
                }
                guard let body = draft.crossSideTransactionCreate(
                    accounts: accounts,
                    budgetId: budgetId,
                    now: now,
                    conversion: conversion
                ) else { return }
                try await store.createCrossSideTransfer(body)
            } else if let body = draft.createBody(now: now) {
                try await store.createTransfer(body)
            }
            dismiss()
        } catch {
            errorMessage = DomainErrorLocalizer.localize(error)
        }
    }

    func delete() async {
        guard let stored = draft.stored else { return }
        do {
            try await store.deleteTransfer(id: stored.id)
            dismiss()
        } catch {
            errorMessage = DomainErrorLocalizer.localize(error)
        }
    }
}
