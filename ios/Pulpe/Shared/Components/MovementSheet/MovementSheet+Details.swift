import SwiftUI

/// The lower half of the movement sheet: the savings origin of an income, the details card,
/// the edit-only actions and the submit button.
extension MovementSheet {
    // MARK: - Savings origin (PUL-329 / PUL-292)

    @ViewBuilder
    var savingsOriginCard: some View {
        if savingsOriginRule.isOffered, realization == nil {
            FormCard {
                SavingsOriginToggle(
                    isOn: $isFromSavings,
                    origin: $savingsOrigin,
                    offersRepay: onRequestSavingsWithdrawal != nil,
                    tintColor: Color.pulpePrimary
                )
                if savingsOriginRule.isActive {
                    SavingsGoalPickerField(
                        selection: $savingsGoalId,
                        mode: .withdrawal,
                        withdrawalAmount: convertedAmount,
                        withdrawalRefreshToken: withdrawalRefreshToken,
                        onWithdrawalReadinessChange: { isWithdrawalReady = $0 },
                        onWithdrawalRemainingChange: { goalRemaining = $0 },
                        style: .row
                    )
                }
            }
            .transition(.opacity)
        }
    }

    // MARK: - Counterpart (PUL-396)

    var counterpartCard: some View {
        FormCard {
            AssetPickerField(selection: $assetId, kind: kind, accountId: accountId)
            if kind != .income {
                ExpenseSuggestion(
                    kind: kind,
                    savingsGoalId: nil,
                    amount: amount,
                    counterpartId: assetId,
                    currency: inputCurrency,
                    onConvert: { kind = .expense }
                )
            }
        }
    }

    // MARK: - Details

    @ViewBuilder
    var detailsCard: some View {
        if isEditing {
            FormCard {
                CheckedToggle(isOn: $isChecked, tintColor: Color.pulpePrimary, style: .row)
                FormRowDivider()
                TransactionDateSelector(date: $transactionDate, currency: userSettingsStore.currency, style: .row)
                FormRowDivider()
                TagPickerField(selection: $selectedTagIds, style: .row)
            }
        } else if !routesToWithdrawal, !savingsOriginRule.isActive {
            FormCard {
                if realization == nil {
                    CheckedToggle(isOn: $isChecked, tintColor: Color.pulpePrimary, style: .row)
                    FormRowDivider()
                }
                TransactionDateSelector(date: $transactionDate, currency: userSettingsStore.currency, style: .row)
                FormRowDivider()
                TagPickerField(selection: $selectedTagIds, style: .row)
            }
        }
    }

    /// The announced withdrawal being realized: which goal, what it holds, what is left to take.
    func realizationHeader(_ realization: AddAllocatedTransactionLogic.RealizationPrefill) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            SavingsGoalSourceLabel(source: realization.goalSource)
            if let confirmedBalance {
                Text("Solde actuel · \(confirmedBalance.asCurrency(userSettingsStore.currency))")
                    .font(PulpeTypography.footnote)
                    .foregroundStyle(Color.onSurfaceVariant)
                    .sensitiveAmount()
            }
            if let remaining = realization.remainingAmount {
                Text("Montant restant prévu · \(remaining.asCurrency(userSettingsStore.currency))")
                    .font(PulpeTypography.footnote)
                    .foregroundStyle(Color.onSurfaceVariant)
                    .sensitiveAmount()
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - Actions

    var canSpread: Bool {
        guard let tx = context.editing, editActions?.spread != nil else { return false }
        return tx.budgetLineId == nil && tx.kind != .income
    }

    /// A free, unpointed movement can move to next month, as on the web (PUL-22 CA1/CA6).
    var postponeAction: MovementPostpone? {
        guard let tx = context.editing,
              EditTransactionLogic.canPostpone(tx, isCheckedInSheet: isChecked) else { return nil }
        return editActions?.postpone
    }

    @ViewBuilder
    var editButtons: some View {
        if let tx = context.editing, let editActions {
            // One row when it fits, then the deletion on its own row, then one action per row.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: DesignTokens.Spacing.md) {
                    secondaryEditButtons(tx, editActions)
                    deleteButton(tx, editActions)
                }
                VStack(spacing: DesignTokens.Spacing.sm) {
                    HStack(spacing: DesignTokens.Spacing.md) { secondaryEditButtons(tx, editActions) }
                    deleteButton(tx, editActions)
                }
                VStack(spacing: DesignTokens.Spacing.sm) {
                    secondaryEditButtons(tx, editActions)
                    deleteButton(tx, editActions)
                }
            }
        }
    }

    @ViewBuilder
    private func secondaryEditButtons(_ tx: Transaction, _ editActions: MovementSheetEditActions) -> some View {
        if canSpread {
            Button("Lisser sur plusieurs mois") {
                dismiss()
                editActions.spread?(tx)
            }
            .secondaryButtonStyle(size: .small)
            .accessibilityIdentifier("movementSpread")
        }
        if let postponeAction {
            Button("Reporter") { isConfirmingPostpone = true }
                .secondaryButtonStyle(size: .small)
                .accessibilityIdentifier("movementPostpone")
                // On the button itself, so the iPad and iOS 26 popover points at it.
                .confirmationDialog(
                    postponeAction.nextMonth.map { AppLocale.string("Reporter en \($0) ?") }
                        ?? AppLocale.string("Reporter au mois suivant ?"),
                    isPresented: $isConfirmingPostpone,
                    titleVisibility: .visible
                ) {
                    Button("Reporter") {
                        dismiss()
                        postponeAction.perform(tx)
                    }
                    .accessibilityIdentifier("postponeConfirmButton")
                }
        }
    }

    private func deleteButton(_ tx: Transaction, _ editActions: MovementSheetEditActions) -> some View {
        Button("Supprimer") {
            dismiss()
            editActions.delete(tx)
        }
        .destructiveButtonStyle(size: .small)
        .accessibilityIdentifier("movementDelete")
    }

    var submitTitle: String {
        if isEditing { return AppLocale.string("Enregistrer") }
        if routesToWithdrawal { return AppLocale.string("Continuer") }
        if realization != nil { return AppLocale.string("Confirmer le retrait") }
        guard let amount, amount > 0 else { return AppLocale.string("Ajouter") }
        return AppLocale.string("Ajouter \(amount.asCurrency(inputCurrency))")
    }

    var submitButton: some View {
        VStack(spacing: DesignTokens.Spacing.sm) {
            Button { Task { await submit() } } label: {
                Text(submitTitle).contentTransition(.numericText())
            }
            .disabled(!canSubmit)
            .primaryButtonStyle(isEnabled: canSubmit)
            .accessibilityIdentifier(isEditing ? "movementSave" : "addTransactionSubmit")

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
