import SwiftUI

/// « Choisir »: the separated accounts whose money is on the bank account I am comparing. Each tap
/// toggles one in the comparison's flow; the value shown is the one read when the comparison opened,
/// then after each pointing or choice.
struct ReconcileSeparatedSheet: View {
    let flow: ReconcileAccountsFlow
    let currency: SupportedCurrency

    @Environment(\.dismiss) private var dismiss
    @Environment(AssetStore.self) private var assetStore

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(flow.separatedAccounts) { account in
                        row(account)
                    }
                } header: {
                    Text("Coche ceux dont l'argent est sur un compte que tu compares.")
                        .textCase(nil)
                }
            }
            .scrollContentBackground(.hidden)
            .pulpeBackground()
            .localizedNavigationTitle("Comptes séparés")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("OK") { dismiss() }
                        .accessibilityIdentifier("reconcileSeparatedDone")
                }
            }
        }
        .standardSheetPresentation(detents: [.medium, .large])
    }

    private func row(_ account: Asset) -> some View {
        let isChosen = flow.chosenSeparatedIds.contains(account.id)
        let value = account.latestValue.asCurrency(currency)
        return Button {
            Task {
                await flow.toggleSeparated(id: account.id) { await assetStore.separatedAccounts(currency: currency) }
            }
        } label: {
            HStack(spacing: DesignTokens.Spacing.md) {
                Image(systemName: isChosen ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(isChosen ? Color.pulpePrimary : Color.textTertiary)
                    .accessibilityHidden(true)
                Text(account.name)
                    .font(PulpeTypography.rowTitle)
                    .foregroundStyle(Color.textPrimary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text(verbatim: value)
                    .font(PulpeTypography.rowAmount)
                    .monospacedDigit()
                    .foregroundStyle(Color.textPrimary)
                    .sensitiveAmount()
            }
            .frame(minHeight: DesignTokens.TapTarget.minimum)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(AppLocale.string("\(account.name), \(value)"))
        .accessibilityAddTraits(isChosen ? .isSelected : [])
        .accessibilityIdentifier("reconcileSeparatedRow")
    }
}

extension AssetStore {
    /// The separated accounts with their value now, `nil` when the read failed.
    func separatedAccounts(currency: SupportedCurrency) async -> [Asset]? {
        await forceRefresh()
        guard !hasError else { return nil }
        return AccountSides.accountChoices(activeAssets, request: .reconcile(currency: currency)).separated
    }
}
