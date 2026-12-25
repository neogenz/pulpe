import SwiftUI

/// The field a row focuses: its name or its amount.
enum ReconcileAccountField: Hashable {
    case label(UUID)
    case amount(UUID)
}

/// One account of step 1. A « Mon patrimoine » item shows its name, with « Je dois » under a debt;
/// a free row names itself and picks « J'ai » or « Je dois ».
struct ReconcileAccountRow: View {
    let flow: ReconcileAccountsFlow
    let account: AccountReconciliation.Account
    let number: Int
    let currency: SupportedCurrency
    var focus: FocusState<ReconcileAccountField?>.Binding
    let remove: () -> Void

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    private var asset: Asset? { flow.asset(id: account.id) }
    private var isInvalid: Bool { flow.hasInvalidAmount(id: account.id) }
    private var displayName: String {
        let name = (asset?.name ?? account.label).trimmingCharacters(in: .whitespacesAndNewlines)
        return name.isEmpty ? AppLocale.string("Compte \(number)") : name
    }

    /// Rows are addressed by id, so removing one never shifts another row's binding.
    private var row: Binding<AccountReconciliation.Account> {
        Binding(
            get: { flow.accounts.first { $0.id == account.id } ?? account },
            set: { updated in
                guard let index = flow.accounts.firstIndex(where: { $0.id == account.id }) else { return }
                flow.accounts[index] = updated
            }
        )
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            // The name on the left, the amount on the right (V2 « Comparer avec mes comptes »);
            // stacked at accessibility sizes, where a long name would leave the amount no room.
            if dynamicTypeSize.isAccessibilitySize {
                HStack(spacing: DesignTokens.Spacing.md) {
                    nameBlock
                    removeButton
                }
                amountField
            } else {
                HStack(spacing: DesignTokens.Spacing.md) {
                    nameBlock
                    amountField
                    removeButton
                }
            }
            if asset == nil { sidePicker }
            if isInvalid {
                Text("Chiffres et 2 décimales au plus")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.errorPrimary)
            }
            if let asset {
                // A card's figure is what is owed so far, not the limit the bank also shows.
                if asset.direction == .owe {
                    caption(AppLocale.string("Tout ce que tu dois, achats récents compris. Pas ta limite."))
                }
            }
        }
        .padding(.vertical, DesignTokens.Spacing.md)
    }

    @ViewBuilder
    private var nameBlock: some View {
        if let asset {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                assetName(asset)
                if account.isOwed {
                    Text("Je dois")
                        .font(PulpeTypography.captionRegular)
                        .foregroundStyle(Color.textSecondary)
                }
            }
            .frame(maxWidth: .infinity, minHeight: DesignTokens.TapTarget.minimum, alignment: .leading)
            // A named account has one field: touching its name starts the balance too.
            .contentShape(.interaction, Rectangle())
            .onTapGesture { focus.wrappedValue = .amount(account.id) }
        } else {
            nameField
        }
    }

    private func assetName(_ asset: Asset) -> some View {
        Text(asset.name)
            .font(PulpeTypography.rowTitle)
            .foregroundStyle(Color.textPrimary)
            .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func caption(_ text: String) -> some View {
        Text(text)
            .font(PulpeTypography.captionRegular)
            .foregroundStyle(Color.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
    }

    private var nameField: some View {
        TextField(
            AppLocale.string("Nom du compte"),
            text: row.label,
            prompt: Text("Nom du compte").foregroundStyle(Color.textTertiary)
        )
            .font(PulpeTypography.rowTitle)
            .foregroundStyle(Color.textPrimary)
            .focused(focus, equals: .label(account.id))
            .submitLabel(.next)
            .onSubmit { focus.wrappedValue = .amount(account.id) }
            .accessibilityLabel(AppLocale.string("Nom du compte \(number)"))
    }

    private var removeButton: some View {
        Button(action: remove) {
            Image(systemName: "xmark")
                .font(PulpeTypography.captionRegular.weight(.semibold))
                .foregroundStyle(Color.textSecondary)
                .frame(width: DesignTokens.TapTarget.minimum, height: DesignTokens.TapTarget.minimum)
        }
        .iconButtonStyle()
        .accessibilityLabel(AppLocale.string("Retirer \(displayName) de la liste"))
        .accessibilityIdentifier("reconcileRemoveAccount")
    }

    private var sidePicker: some View {
        SegmentedPicker(selection: row.isOwed, title: nil, options: [false, true]) { isOwed in
            isOwed ? Text("Je dois") : Text("J'ai")
        }
        .accessibilityLabel(AppLocale.string("\(displayName) : ce que j'ai ou ce que je dois"))
        .accessibilityIdentifier("reconcileSidePicker")
    }

    // MARK: - Balance

    /// A typed balance as the app writes amounts; unreadable text stays as typed, so the error has its cause.
    static func groupedText(_ text: String, currency: SupportedCurrency) -> String {
        guard case .valid(let cents) = AccountReconciliation.parseAmount(text) else { return text }
        return AccountReconciliation.amount(cents: cents).asMinusSignedAmount(for: currency)
    }

    /// Raw while it is typed, grouped once the field is left: « 2911.50 » becomes « 2'911.50 ».
    private var displayedAmount: Binding<String> {
        let isTyping = focus.wrappedValue == .amount(account.id)
        return Binding(
            get: {
                isTyping ? row.wrappedValue.amountText
                    : Self.groupedText(row.wrappedValue.amountText, currency: currency)
            },
            set: { typed in
                // The first key can land before the field drops its grouped text.
                let separator = Formatters.amountFormatter(for: currency).groupingSeparator ?? ""
                row.wrappedValue.amountText = typed.replacingOccurrences(of: separator, with: "")
            }
        )
    }

    /// The balance without a frame: the green caret marks the field, the error turns it red.
    private var amountField: some View {
        HStack(spacing: DesignTokens.Spacing.none) {
            // A pasted « -800 » already carries its sign: no second one in front.
            let typed = account.amountText.trimmingCharacters(in: .whitespacesAndNewlines)
            if account.isOwed, !typed.hasPrefix("-"), !typed.hasPrefix("\u{2212}") {
                Text(verbatim: "\u{2212}")
            }
            TextField(
                "",
                text: displayedAmount,
                prompt: Text(verbatim: Formatters.amountFormatter(for: currency).string(from: 0) ?? "0.00")
                    .foregroundStyle(Color.textTertiary)
            )
            .keyboardType(.decimalPad)
            .multilineTextAlignment(.trailing)
            .lineLimit(1)
            .fixedSize()
            .tint(Color.pulpePrimary)
            .focused(focus, equals: .amount(account.id))
            .accessibilityLabel(AppLocale.string("Solde du compte \(number)"))
            // The value only, as the web: the field stays readable.
            .sensitiveAmount()
        }
        .font(PulpeTypography.impactAmount)
        .foregroundStyle(isInvalid ? Color.errorPrimary : Color.textPrimary)
        .frame(minHeight: DesignTokens.TapTarget.minimum)
        .contentShape(.interaction, Rectangle())
        .onTapGesture { focus.wrappedValue = .amount(account.id) }
    }
}
