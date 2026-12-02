import SwiftUI

/// « Cet argent est sur un de tes comptes ? » (PUL-393): a new separated account can take its money
/// from one of the budget's accounts, which then goes down by the same amount. Nothing is shown
/// where the shared rule offers no account.
struct AssetCreationSourceField: View {
    let draft: AssetFormDraft
    @Binding var selection: String?
    let isEditing: Bool

    @Environment(AssetStore.self) private var store

    var body: some View {
        if draft.showsCreationSource(isEditing: isEditing, accounts: store.netWorth?.assets ?? []) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                AccountPickerField(
                    selection: $selection,
                    title: AppLocale.string("Cet argent est sur un de tes comptes ?"),
                    request: draft.creationSourceRequest,
                    noneTitle: AppLocale.string("Non")
                )
                if let sentence {
                    Text(sentence)
                        .font(PulpeTypography.captionRegular)
                        .foregroundStyle(Color.textSecondary)
                        .padding(.horizontal, DesignTokens.Spacing.xs)
                }
            }
        }
    }

    private var sentence: String? {
        guard let netWorth = store.netWorth else { return nil }
        return draft.creationSourceSentence(
            accounts: netWorth.assets, rates: netWorth.rates, baseCurrency: netWorth.totals.baseCurrency, now: Date()
        )
    }
}
