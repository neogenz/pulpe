import SwiftUI

/// « Son argent est sur » (PUL-388): the budget account where a separated account's money sits at the bank.
/// « Comparer avec mes comptes » reads it to take that money out of the bank balance. Nothing is shown
/// where the shared rule offers no account.
struct AssetHoldingAccountField: View {
    let draft: AssetFormDraft
    @Binding var selection: String?

    @Environment(AssetStore.self) private var store
    @Environment(FeatureFlagsStore.self) private var featureFlags

    var body: some View {
        let accounts = store.netWorth?.assets ?? []
        if draft.showsHoldingAccount(flagEnabled: featureFlags.isNetWorthEnabled, accounts: accounts) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                AccountPickerField(
                    selection: Binding(
                        get: { draft.offeredHoldingAccountId(accounts: accounts) },
                        set: { selection = $0 }
                    ),
                    title: AppLocale.string("Son argent est sur"),
                    request: draft.holdingAccountRequest
                )
                Text("Le compte du budget où cet argent se trouve à la banque.")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .padding(.horizontal, DesignTokens.Spacing.xs)
            }
        }
    }
}
