import SwiftUI

/// Resolves my accounts and what I owe, followed or not, and the separated accounts « Choisir »
/// offers, from the shared `reconcile` list, before the reconciliation sheet is built, since its flow
/// seeds its rows once. Flag off or a failed read: `nil`, the sheet has free rows only and writes
/// nothing to « Mon patrimoine ».
struct ReconcileLinkedAccountsGate<Content: View>: View {
    /// Called when the sheet goes away before the accounts were read: `content` never showed, so it could not report leaving.
    var onLeaveWhileLoading: (@MainActor () -> Void)?
    /// The choices, and whether they come from an earlier load because the read made on opening failed.
    @ViewBuilder let content: (AccountChoices?, _ isReadFailed: Bool) -> Content

    @Environment(FeatureFlagsStore.self) private var featureFlags
    @Environment(AssetStore.self) private var assetStore
    @Environment(UserSettingsStore.self) private var userSettingsStore
    @State private var accounts: AccountChoices?
    @State private var isReadFailed = false
    @State private var isResolved = false

    var body: some View {
        if !featureFlags.isNetWorthEnabled {
            content(nil, false)
        } else if isResolved {
            content(accounts, isReadFailed)
        } else {
            ProgressView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color.sheetBackground)
                .onDisappear { if !isResolved { onLeaveWhileLoading?() } }
                .task {
                    // Always fresh: a line checked a minute ago already moved the value « Choisir »
                    // shows. A failed refresh keeps the assets of an earlier load: the choices are built
                    // from them, reported to `content`, so the flow blocks the write until a read succeeds.
                    await assetStore.forceRefresh()
                    if !assetStore.hasError {
                        accounts = AccountSides.accountChoices(
                            assetStore.activeAssets, request: .reconcile(currency: userSettingsStore.currency)
                        )
                        isReadFailed = assetStore.error != nil
                    }
                    isResolved = true
                }
        }
    }
}
