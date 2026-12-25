import SwiftUI

/// « Choisir »: the separated accounts whose money is on the bank account I am comparing. Each tap
/// toggles one in the comparison's flow; the value shown is the one read when the comparison opened,
/// then after each pointing and when « Choisir » closes.
struct ReconcileSeparatedSheet: View {
    let flow: ReconcileAccountsFlow
    let currency: SupportedCurrency

    @Environment(\.dismiss) private var dismiss
    @Environment(\.amountsHidden) private var amountsHidden
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(flow.separatedAccounts) { account in
                        row(account)
                    }
                } header: {
                    Text("Choisis ceux dont l'argent est sur un compte que tu compares.")
                        .textCase(nil)
                }
            }
            .scrollContentBackground(.hidden)
            .pulpeBackground()
            .barTitle("Comptes séparés")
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
        let value = account.latestValue.asMinusSignedCurrency(currency)
        let layout = dynamicTypeSize.rowLayout()
        return Button {
            flow.toggleSeparated(id: account.id)
        } label: {
            HStack(spacing: DesignTokens.Spacing.md) {
                Image(systemName: isChosen ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(isChosen ? Color.pulpePrimary : Color.textTertiary)
                    .accessibilityHidden(true)
                layout {
                    Text(account.name)
                        .font(PulpeTypography.rowTitle)
                        .foregroundStyle(Color.textPrimary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(verbatim: value)
                        .font(PulpeTypography.rowAmount)
                        .monospacedDigit()
                        .foregroundStyle(Color.textPrimary)
                        .lineLimit(1)
                        .minimumScaleFactor(DesignTokens.TextScale.floor)
                        .sensitiveAmount()
                }
            }
            .frame(minHeight: DesignTokens.TapTarget.minimum)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(amountsHidden ? account.name : AppLocale.string("\(account.name), \(value)"))
        .accessibilityAddTraits(isChosen ? .isSelected : [])
        .accessibilityIdentifier("reconcileSeparatedRow")
    }
}
