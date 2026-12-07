import SwiftUI

/// « Cet argent est sur un de tes comptes ? » (PUL-393): a new separated account can take its money
/// from one of the budget's accounts, which then goes down by the same amount. Nothing is shown
/// where the shared rule offers no account.
struct AssetCreationSourceField: View {
    let draft: AssetFormDraft
    @Binding var selection: String?
    @Binding var countsInBudgetAnswer: Bool?
    let isEditing: Bool

    @Environment(AssetStore.self) private var store
    @Environment(\.amountsHidden) private var amountsHidden

    var body: some View {
        if draft.showsCreationSource(isEditing: isEditing, accounts: store.netWorth?.assets ?? []) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                AccountPickerField(
                    selection: Binding(
                        get: { draft.offeredFundedFromAssetId(accounts: accounts) },
                        set: { selection = $0 }
                    ),
                    title: AppLocale.string("Cet argent est sur un de tes comptes ?"),
                    request: draft.creationSourceRequest,
                    noneTitle: AppLocale.string("Non")
                )
                if let sentence {
                    Text(sentence)
                        .font(PulpeTypography.captionRegular)
                        .foregroundStyle(Color.textSecondary)
                        .padding(.horizontal, DesignTokens.Spacing.xs)
                        .sensitiveAmount()
                }
                if draft.showsBudgetFunding(accounts: accounts, baseCurrency: baseCurrency) { budgetQuestion }
            }
        }
    }

    private var accounts: [Asset] { store.netWorth?.assets ?? [] }
    private var baseCurrency: SupportedCurrency { store.netWorth?.totals.baseCurrency ?? .chf }

    /// « Cet argent compte-t-il déjà dans ton budget ? »: no answer is chosen, each says what it does.
    private var budgetQuestion: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            Text("Cet argent compte-t-il déjà dans ton budget ?")
                .font(PulpeTypography.rowTitle)
                .foregroundStyle(Color.textPrimary)
                .padding(.horizontal, DesignTokens.Spacing.xs)
                .accessibilityAddTraits(.isHeader)
            answerRow(
                title: AppLocale.string("Oui"), isOn: true,
                effect: draft.budgetFundingEffect(accounts: accounts, baseCurrency: baseCurrency)
            )
            answerRow(
                title: AppLocale.string("Non"), isOn: false, effect: AppLocale.string("Ton disponible ne bouge pas")
            )
        }
    }

    private func answerRow(title: String, isOn: Bool, effect: String?) -> some View {
        let isChosen = countsInBudgetAnswer == isOn
        // The row reads as one element: « Oui »'s hidden amount must leave its spoken label too.
        let spokenEffect = isOn && amountsHidden ? nil : effect
        return Button {
            countsInBudgetAnswer = isOn
        } label: {
            HStack(alignment: .top, spacing: DesignTokens.Spacing.md) {
                Image(systemName: isChosen ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(isChosen ? Color.pulpePrimary : Color.textTertiary)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                    Text(title)
                        .font(PulpeTypography.rowTitle)
                        .foregroundStyle(Color.textPrimary)
                    if let effect {
                        Text(effect)
                            .font(PulpeTypography.captionRegular)
                            .foregroundStyle(Color.textSecondary)
                            .sensitiveAmount(isOn)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(minHeight: DesignTokens.TapTarget.minimum)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spokenEffect.map { AppLocale.string("\(title). \($0)") } ?? title)
        .accessibilityAddTraits(isChosen ? .isSelected : [])
        .accessibilityIdentifier(isOn ? "assetBudgetFundingYes" : "assetBudgetFundingNo")
    }

    private var sentence: String? {
        guard let netWorth = store.netWorth else { return nil }
        return draft.creationSourceSentence(
            accounts: netWorth.assets, rates: netWorth.rates, baseCurrency: netWorth.totals.baseCurrency, now: Date()
        )
    }
}
