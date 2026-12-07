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
    @Environment(\.dismiss) private var dismiss

    @State private var draft: TransferFormDraft
    @State private var amountText: String
    @State private var errorMessage: String?
    @State private var isConfirmingDelete = false
    @State private var now = Date()
    @FocusState private var focus: Field?

    private enum Field: Hashable {
        case amount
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

    private var currency: SupportedCurrency {
        accounts.first { $0.id == (draft.fromId ?? draft.toId) }?.currency ?? baseCurrency
    }

    private var canSubmit: Bool {
        draft.canSubmit(accounts: accounts, now: now) && !store.isSaving
    }

    private var effect: MovementImpact? {
        MovementImpact(effect: store.transferEffect(before: draft.storedItem, after: draft.item(now: now)))
    }

    var body: some View {
        SheetFormContainer(title: draft.title(), isLoading: false, focus: $focus, focusOrder: [.amount]) {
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
            if let effect {
                ImpactBlock(title: effect.title(currency: baseCurrency), impact: effect, currency: baseCurrency)
            }
            if let errorMessage {
                ErrorBanner(message: errorMessage) { self.errorMessage = nil }
            }
            submitButton
            if draft.isEditing { deleteButton }
        }
        .sheet(isPresented: $isConfirmingDelete) { deletionSheet }
    }

    // MARK: - Fields

    @ViewBuilder
    private var accountRows: some View {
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
            FormRowDivider()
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

    /// An account that cannot change: a creation line's, or the one a deleted account left behind.
    private func readOnlyRow(title: String, id: String?) -> some View {
        HStack {
            Text(title)
                .font(PulpeTypography.listRowTitle)
                .foregroundStyle(Color.textPrimary)
            Spacer(minLength: DesignTokens.Spacing.sm)
            Text(accounts.first { $0.id == id }?.name ?? AppLocale.string("Compte supprimé"))
                .foregroundStyle(Color.onSurfaceVariant)
                .lineLimit(1)
        }
        .frame(minHeight: DesignTokens.ListRow.minHeight)
        .accessibilityElement(children: .combine)
    }

    private var submitButton: some View {
        Button {
            Task { await submit() }
        } label: {
            Text(draft.submitTitle())
        }
        .disabled(!canSubmit)
        .primaryButtonStyle(isEnabled: canSubmit)
        .accessibilityIdentifier("transferFormSubmit")
    }

    private var deleteButton: some View {
        Button(draft.deleteTitle()) { isConfirmingDelete = true }
            .destructiveButtonStyle()
            .accessibilityIdentifier("transferFormDelete")
    }

    private var deletionSheet: some View {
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

    private func submit() async {
        guard canSubmit else { return }
        errorMessage = nil
        do {
            if let stored = draft.stored {
                if let body = draft.updateBody(now: now) { try await store.updateTransfer(id: stored.id, body) }
            } else if let body = draft.createBody(now: now) {
                try await store.createTransfer(body)
            }
            dismiss()
        } catch {
            errorMessage = DomainErrorLocalizer.localize(error)
        }
    }

    private func delete() async {
        guard let stored = draft.stored else { return }
        do {
            try await store.deleteTransfer(id: stored.id)
            dismiss()
        } catch {
            errorMessage = DomainErrorLocalizer.localize(error)
        }
    }
}
