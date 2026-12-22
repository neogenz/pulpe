import SwiftUI

extension AccountChoices {
    var isEmpty: Bool { own.isEmpty && owe.isEmpty && separated.isEmpty }
}

/// Form field for the account « d'en face » of a prévision: « Versée sur », « Dette remboursée » or
/// « Tiré de ». The list and the title come from `AccountSides`; the field renders nothing when the
/// `net_worth` flag is off or the list is empty, so callers place it unconditionally.
/// `selection` is the asset id (`nil` = « Aucun »).
struct AssetPickerField: View {
    @Binding var selection: String?
    let kind: TransactionKind
    /// The movement's « Compte » (`nil` = « Aucun »): the list depends on its side.
    let accountId: String?
    var style: FormRowStyle = .row

    @Environment(AssetStore.self) private var store
    @Environment(FeatureFlagsStore.self) private var featureFlags

    /// Whether the field is visible: lets a caller keep an otherwise empty card out of the layout.
    static func isShown(flagEnabled: Bool, choices: AccountChoices) -> Bool {
        flagEnabled && !choices.isEmpty
    }

    private var choices: AccountChoices {
        store.accountChoices(.counterpart(kind: kind, accountId: accountId, selectedId: selection))
    }

    private var selectedAsset: Asset? {
        guard let selection else { return nil }
        return store.netWorth?.assets.first { $0.id == selection }
    }

    private func title(_ choices: AccountChoices) -> String {
        switch AccountSides.counterpartLabel(kind: kind, choices: choices) {
        case .paidInto: AppLocale.string("Versée sur")
        case .repaid: AppLocale.string("Dette remboursée")
        case .drawnFrom: AppLocale.string("Tiré de")
        }
    }

    var body: some View {
        if featureFlags.isNetWorthEnabled {
            // A container that always renders: an empty Group never runs its `.task`.
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                if !choices.isEmpty { menu(choices: choices) }
            }
            .task { await store.loadIfNeeded() }
        }
    }

    private func menu(choices: AccountChoices) -> some View {
        let none = AppLocale.string("Aucun")
        let title = title(choices)
        return Menu {
            savingsGoalPickerButton(title: none, isSelected: selection == nil) { selection = nil }
            AccountChoiceSections(choices: choices, selection: $selection)
        } label: {
            savingsGoalMenuLabel(
                style: style,
                title: title,
                value: selectedAsset?.name ?? none,
                isPlaceholder: selectedAsset == nil
            )
        }
        .accessibilityLabel(title)
        .accessibilityValue(selectedAsset?.name ?? none)
    }
}

/// The three groups of an account list: what I have, what I owe, what is kept apart.
struct AccountChoiceSections: View {
    let choices: AccountChoices
    @Binding var selection: String?

    var body: some View {
        section(AppLocale.string("Ce que j'ai"), assets: choices.own, subtitle: Self.inBudgetTag(choices))
        section(AppLocale.string("Ce que je dois"), assets: choices.owe)
        section(
            AppLocale.string("Séparés du budget"), assets: choices.separated,
            subtitle: AppLocale.string("Séparé du budget")
        )
    }

    /// Tells the budget's own accounts apart from the separated ones, so only when the list shows both.
    static func inBudgetTag(_ choices: AccountChoices) -> String? {
        choices.separated.isEmpty ? nil : AppLocale.string("Dans le budget")
    }

    @ViewBuilder
    private func section(_ name: String, assets: [Asset], subtitle: String? = nil) -> some View {
        if !assets.isEmpty {
            Section(name) {
                ForEach(assets) { asset in
                    savingsGoalPickerButton(title: asset.name, subtitle: subtitle, isSelected: asset.id == selection) {
                        selection = asset.id
                    }
                }
            }
        }
    }
}

/// An Épargne paid into a separated account with no goal is probably a Dépense (CA10): offers to
/// change its nature, which keeps the amount, the « Compte » and the account « d'en face ».
struct ExpenseSuggestion: View {
    let kind: TransactionKind
    let savingsGoalId: String?
    let amount: Decimal?
    let counterpartId: String?
    let currency: SupportedCurrency
    let onConvert: () -> Void

    @Environment(AssetStore.self) private var store

    static func isShown(
        kind: TransactionKind, savingsGoalId: String?, amount: Decimal?, counterpartIsSeparated: Bool
    ) -> Bool {
        kind == .saving && savingsGoalId == nil && (amount ?? 0) > 0 && counterpartIsSeparated
    }

    private var isShown: Bool {
        let separated = store.netWorth?.assets.first { $0.id == counterpartId }?.separatedFromBudget ?? false
        return Self.isShown(kind: kind, savingsGoalId: savingsGoalId, amount: amount, counterpartIsSeparated: separated)
    }

    var body: some View {
        if isShown, let amount {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                Text(AppLocale.string(
                    "Si ces \(amount.asAmount(for: currency)) paient un loyer ou des courses, c'est une Dépense."
                ))
                    .font(PulpeTypography.footnote)
                    .foregroundStyle(Color.onSurfaceVariant)
                Button(AppLocale.string("En faire une Dépense"), action: onConvert)
                    .font(PulpeTypography.footnote)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.bottom, DesignTokens.Spacing.lg)
        }
    }
}
