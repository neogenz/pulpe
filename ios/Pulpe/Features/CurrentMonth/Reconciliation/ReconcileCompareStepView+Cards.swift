import SwiftUI

// MARK: - Cards

extension ReconcileCompareStepView {
    /// Checking card purchases on the bill day is right too: then what I owe has no place here.
    var owedBox: some View {
        let owed = AccountReconciliation.amount(cents: flow.oweCents).asInlineCurrency(currency)
        // Hidden amounts leave the action readable: the label drops its amount instead of blurring.
        let remove = amountsHidden
            ? AppLocale.string("Retirer « Je dois »") : AppLocale.string("Retirer « Je dois \(owed) »")
        return FormCard {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                Text("Tu pointes tes achats de carte à la facture ?")
                    .font(PulpeTypography.rowTitleRegular)
                    .foregroundStyle(Color.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                Button {
                    withAnimation(reduceMotion ? nil : DesignTokens.Animation.gentleSpring) { flow.removeOwedRows() }
                } label: {
                    Text(remove).monospacedDigit()
                }
                .secondaryButtonStyle(size: .small)
                .disabled(flow.isChecking || flow.isSubmitting)
                .accessibilityIdentifier("reconcileRemoveOwedButton")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, DesignTokens.Spacing.lg)
        }
    }

    /// Under 10, an example says what such a gap can be: a café paid 3.80 and noted 3, never my own
    /// money, so it is the one amount of the step written without the currency, as on the web.
    func smallGapCard(gap: Decimal) -> some View {
        let cafe: (paid: Decimal, noted: Decimal) = gap < 0 ? (Decimal(380) / 100, 3) : (3, Decimal(380) / 100)
        let paid = cafe.paid.asAmount(for: currency), noted = cafe.noted.asAmount(for: currency)
        return FormCard {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                Text("Un arrondi ou des frais de ta banque ?")
                    .font(PulpeTypography.rowTitle)
                    .foregroundStyle(Color.textPrimary)
                Text(AppLocale.string("Café · payé \(paid) · noté \(noted)"))
                    .font(PulpeTypography.captionRegular)
                    .monospacedDigit()
                    .foregroundStyle(Color.textSecondary)
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, DesignTokens.Spacing.lg)
        }
    }

    /// « Sur tes comptes », or with chosen separated accounts the bank, what each takes out, and what is left
    /// for the budget. A chosen account that is overdrawn takes out a negative figure, shown as « +500 ».
    @ViewBuilder
    func bankLines(_ comparison: ReconcileAccountsFlow.Comparison) -> some View {
        if comparison.deductions.isEmpty {
            figureRow(AppLocale.string("Sur tes comptes")) {
                Text(verbatim: comparison.accounts.asMinusSignedCurrency(currency))
            }
        } else {
            figureRow(AppLocale.string("À la banque")) {
                Text(verbatim: comparison.accounts.asMinusSignedCurrency(currency))
            }
            ForEach(comparison.deductions, id: \.accountId) { deduction in
                FormRowDivider()
                figureRow(AppLocale.string("Dont \(deduction.name)")) {
                    Text(verbatim: signedCurrency(-deduction.value))
                }
            }
            FormRowDivider()
            figureRow(AppLocale.string("Pour ton budget")) {
                Text(verbatim: comparison.forBudget.asMinusSignedCurrency(currency))
            }
        }
    }

    /// The gap is worth exactly a separated account I did not choose: its money may still be in the bank balance
    /// (PUL-388). One card per account; « Oui, le retirer » chooses it like « Choisir » does.
    @ViewBuilder
    func gapMatchCards(_ matches: [Asset]) -> some View {
        ForEach(matches) { account in
            FormCard {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                    Text(verbatim: ReconcileAccountsFlow.gapMatchQuestion(
                        for: account, currency: currency, hidesAmounts: amountsHidden,
                        manyBalanceRows: flow.balanceRowCount > 1
                    ))
                        .font(PulpeTypography.rowTitleRegular)
                        .foregroundStyle(Color.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    Button(AppLocale.string("Oui, le retirer")) {
                        Task {
                            await flow.take(id: account.id, reloadSeparated: reloadSeparated)
                            isTitleFocused = true
                        }
                    }
                    .accessibilityLabel(ReconcileAccountsFlow.takeButtonLabel(for: account, among: matches.count))
                    .secondaryButtonStyle(size: .small)
                    .disabled(flow.isBusy)
                    .accessibilityIdentifier("reconcileTakeSeparatedButton")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, DesignTokens.Spacing.lg)
            }
            .accessibilityIdentifier("reconcileGapMatch")
        }
    }

    /// Why « Disponible à dépenser » and the compared figure differ once they match.
    func matchedCard(_ comparison: ReconcileAccountsFlow.Comparison) -> some View {
        let breakdown = AccountReconciliation.matchedBreakdown(
            available: month.available, compared: comparison.realized
        )
        return FormCard {
            // The figure the lines below start from, so the card adds up: 4 120, −320, 3 800.
            bankLines(comparison)
            FormRowDivider()
            if breakdown.stillPlanned != 0 {
                let title = breakdown.stillPlanned < 0
                    ? AppLocale.string("Encore prévu") : AppLocale.string("Encore à recevoir")
                figureRow(title) {
                    Text(verbatim: signedCurrency(breakdown.stillPlanned))
                }
                FormRowDivider()
            }
            // Green says money is left; a month already past its plan stays in ink.
            figureRow(
                AppLocale.string("À dépenser ce mois"),
                tint: breakdown.remaining >= 0 ? Color.financialSavings : Color.textPrimary
            ) {
                Text(verbatim: breakdown.remaining.asMinusSignedCurrency(currency))
            }
        }
        // A bare id on a container would replace the ids of every row in it.
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("reconcileMatchedBreakdown")
    }

    /// The sentence over the rows and the button that leaves them (spec.md §4.2). Below Pulpe, a saving among
    /// the rows shown widens both to savings; a « Je dois » row keeps the card's sentence, not its button.
    static func suggestionsWording(
        _ comparison: ReconcileAccountsFlow.Comparison, hasOwedRow: Bool
    ) -> (lead: String, dismiss: String) {
        guard comparison.gap < 0 else {
            return (
                AppLocale.string("Pointe les revenus que tu vois dans l'app de ta banque."),
                AppLocale.string("Aucun revenu ne correspond")
            )
        }
        let namesSavings = comparison.hasSaving
        let lead = hasOwedRow ? AppLocale.string("Pointe les achats faits avec ta carte.")
            : namesSavings ? AppLocale.string("Pointe les dépenses et l'épargne que tu vois dans l'app de ta banque.")
            : AppLocale.string("Pointe les dépenses que tu vois dans l'app de ta banque.")
        let dismiss = namesSavings
            ? AppLocale.string("Rien ne correspond") : AppLocale.string("Aucune dépense ne correspond")
        return (lead, dismiss)
    }

    /// At a zero gap the rows only stay for unchecking, and once « Voir les autres » lists every kind the sentence
    /// would name the wrong ones: no sentence over the rows then, as on the web.
    static func showsLead(_ comparison: ReconcileAccountsFlow.Comparison, isShowingOthers: Bool) -> Bool {
        comparison.gap != 0 && !isShowingOthers
    }

    /// Checking and unchecking take the same path, so a refusal restores the row the same way.
    func toggle(_ suggestion: Suggestion, isChecked: Bool) async {
        _ = await flow.check(
            suggestion, checked: !isChecked, realizedBalance: realizedBalance,
            reloadSeparated: reloadSeparated, reloadEarlier: ReconcileEarlierMovements.read(budgetId: month.budgetId)
        ) {
            do {
                let didToggle = try await checking.check(suggestion)
                if !didToggle {
                    let message = isChecked
                        ? AppLocale.string("\(suggestion.name) n'a pas pu être remis à pointer — réessaie")
                        : AppLocale.string("\(suggestion.name) n'a pas pu être pointé — réessaie")
                    toastManager.show(message, type: .error)
                }
                return didToggle
            } catch {
                toastManager.show(DomainErrorLocalizer.localize(error), type: .error)
                return false
            }
        }
    }

    /// The buttons under the rows: before any check « Aucun … ne correspond » stands alone; once a row was checked
    /// « Continuer » is the only filled button and the dismiss turns into a text button, and at a zero gap only the
    /// filled « C'est bon, pareil des deux côtés » is left.
    enum SuggestionsActions: Equatable {
        case dismissOnly
        case continueAndDismiss
        case sameBothSides

        static func of(hasTouched: Bool, gap: Decimal) -> Self {
            guard hasTouched else { return .dismissOnly }
            return gap == 0 ? .sameBothSides : .continueAndDismiss
        }
    }

    /// Once a row was tapped, a button leaves the list for the screen the figures call for: « Continuer » while a
    /// gap remains, « C'est bon, pareil des deux côtés » at zero. Before any tap the buttons are the first ones.
    @ViewBuilder
    func suggestionsActions(_ comparison: ReconcileAccountsFlow.Comparison) -> some View {
        let dismiss = Self.suggestionsWording(comparison, hasOwedRow: flow.hasOwedRow).dismiss
        let leaveList = {
            withAnimation(reduceMotion ? nil : DesignTokens.Animation.smoothEaseOut) { flow.dismissSuggestions() }
        }
        let actions = SuggestionsActions.of(hasTouched: flow.hasTouched, gap: comparison.gap)
        if actions == .dismissOnly {
            Button(dismiss, action: leaveList)
                .disabled(flow.isChecking)
                .secondaryButtonStyle()
                .accessibilityIdentifier("reconcileDismissSuggestions")
        } else {
            let title = actions == .sameBothSides
                ? AppLocale.string("C'est bon, pareil des deux côtés") : AppLocale.string("Continuer")
            Button(title, action: leaveList)
                .disabled(flow.isBusy)
                .primaryButtonStyle(isEnabled: !flow.isBusy)
                .accessibilityIdentifier("reconcileContinue")
            if actions == .continueAndDismiss {
                Button(dismiss, action: leaveList)
                    .disabled(flow.isBusy)
                    .tertiaryButtonStyle()
                    .accessibilityIdentifier("reconcileDismissSuggestions")
            }
        }
    }

    /// What the checks of this comparison found; what is left is already in the title.
    func foundBar(found: Decimal, gap: Decimal) -> some View {
        let total = found + gap.absoluteValue
        let progress = total > 0 ? NSDecimalNumber(decimal: found / total).doubleValue : 0
        return VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            ZStack(alignment: .leading) {
                ProgressBarShape(progress: 1).fill(Color.sunk)
                ProgressBarShape(progress: CGFloat(progress)).fill(Color.pulpePrimary)
            }
            .frame(height: DesignTokens.ProgressBar.thickHeight)
            .accessibilityHidden(true)
            Text(AppLocale.string("\(found.asInlineCurrency(currency)) trouvés"))
                .font(PulpeTypography.captionRegular)
                .monospacedDigit()
                .foregroundStyle(Color.textSecondary)
                .sensitiveAmount()
        }
        .padding(.vertical, DesignTokens.Spacing.md)
        .accessibilityIdentifier("reconcileFound")
    }

    func signedCurrency(_ value: Decimal) -> String { value.asSignedInlineCurrency(currency) }
}
