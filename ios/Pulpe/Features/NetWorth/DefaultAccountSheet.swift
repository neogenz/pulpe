import SwiftUI

/// Whether the sheet makes the account the default (« Utiliser par défaut… » in its menu) or takes the
/// role off (its « Par défaut » badge).
enum DefaultAccountMode: Equatable {
    case set, unset

    init(isDefault: Bool) { self = isDefault ? .unset : .set }

    var confirmTitle: String {
        switch self {
        case .set: AppLocale.string("Utiliser par défaut")
        case .unset: AppLocale.string("Ne plus utiliser par défaut")
        }
    }

    /// The setting written once confirmed: the account's id, or none.
    func setting(for asset: Asset) -> String? {
        self == .set ? asset.id : nil
    }

    static var explanation: String {
        AppLocale.string("""
            Pulpe choisira toujours ce compte par défaut quand tu ajoutes une dépense ou une épargne. \
            Tu peux le changer à chaque fois.
            """)
    }
}

/// What the account menu or badge asked for; `sheet(item:)` shows it.
struct DefaultAccountRequest: Identifiable, Equatable {
    let asset: Asset
    let mode: DefaultAccountMode

    var id: String { asset.id }
}

/// Shows what the default account does to « Ajouter une dépense » before it is chosen or removed.
struct DefaultAccountSheet: View {
    let request: DefaultAccountRequest
    let onConfirm: () -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var isPlaying = false

    private var timeline: ReconcileGuideTimeline { .init(isPlaying: isPlaying, reduceMotion: reduceMotion) }

    var body: some View {
        // Scrolls once the largest text sizes make it taller than the screen, so « Annuler » stays reachable.
        ScrollView {
            content
                .padding(DesignTokens.Spacing.lg)
                .padding(.top, DesignTokens.Spacing.md)
                .intrinsicSheetPresentation()
        }
        .scrollBounceBehavior(.basedOnSize)
        .onAppear { isPlaying = true }
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
            Text("Compte par défaut")
                .font(PulpeTypography.stepTitle)
                .foregroundStyle(Color.textPrimary)
                .accessibilityAddTraits(.isHeader)
            window
            Text(DefaultAccountMode.explanation)
                .font(PulpeTypography.bodyLarge)
                .foregroundStyle(Color.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
            Button(request.mode.confirmTitle) {
                onConfirm()
                dismiss()
            }
            .primaryButtonStyle()
            .accessibilityIdentifier("defaultAccountConfirm")
            Button("Annuler") { dismiss() }
                .sheetDismissLinkStyle()
                .frame(maxWidth: .infinity)
                .accessibilityIdentifier("defaultAccountCancel")
        }
    }

    /// The top of the real form, one row per field. Decorative: the text below says the same thing.
    private var window: some View {
        FormCard(title: "Ajouter une dépense") {
            row("Description") { Text("Courses") }
            FormRowDivider()
            row("Payé depuis") {
                PulpeChip(label: request.asset.name, style: .tinted(surface: .accentWash, foreground: .accentInk))
                    .rise(timeline, beat: 1, isShown: timeline.isSettled)
            }
        }
        // Like the guides' scenes: past this size the example splits its words; the text below keeps growing.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .accessibilityHidden(true)
    }

    private func row<Value: View>(_ title: LocalizedStringKey, @ViewBuilder value: () -> Value) -> some View {
        HStack(spacing: DesignTokens.Spacing.md) {
            Text(title).fixedSize()
            Spacer(minLength: DesignTokens.Spacing.sm)
            value()
        }
        .font(PulpeTypography.bodyLarge)
        .foregroundStyle(Color.textPrimary)
        .lineLimit(1)
        .frame(minHeight: DesignTokens.ListRow.formRowHeight)
    }
}
