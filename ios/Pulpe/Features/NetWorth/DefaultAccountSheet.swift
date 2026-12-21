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
                .secondaryButtonStyle()
                .accessibilityIdentifier("defaultAccountCancel")
        }
    }

    /// Decorative: the text below says the same thing.
    private var window: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            Text("Ajouter une dépense")
                .font(PulpeTypography.labelLarge)
                .foregroundStyle(Color.textPrimary)
            fieldLabel("Description")
            box { Text("Courses") }
            fieldLabel("Payé depuis")
            box {
                Text(request.asset.name)
                    .opacity(timeline.isSettled ? 1 : 0)
                    .offset(y: timeline.isSettled ? 0 : DesignTokens.Spacing.xs)
                    .animation(timeline.animation(at: 1), value: timeline.isPlaying)
            }
            .overlay(
                RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.button)
                    .stroke(Color.pulpePrimary, lineWidth: DesignTokens.BorderWidth.thick)
                    .opacity(timeline.isSettled ? 1 : 0)
                    .animation(timeline.animation(at: 2), value: timeline.isPlaying)
            )
        }
        .padding(DesignTokens.Spacing.lg)
        .background(Color.surfaceContainerLowest, in: RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.md))
        .overlay(
            RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.md)
                .stroke(Color.outlineVariant, lineWidth: DesignTokens.BorderWidth.thin)
        )
        .accessibilityHidden(true)
    }

    private func fieldLabel(_ key: LocalizedStringKey) -> some View {
        Text(key).font(PulpeTypography.captionRegular).foregroundStyle(Color.textSecondary)
    }

    private func box<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        content()
            .font(PulpeTypography.bodyLarge)
            .foregroundStyle(Color.textPrimary)
            .frame(maxWidth: .infinity, minHeight: DesignTokens.TapTarget.minimum, alignment: .leading)
            .padding(.horizontal, DesignTokens.Spacing.md)
            .overlay(
                RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.button)
                .stroke(Color.outlineVariant, lineWidth: DesignTokens.BorderWidth.thin)
            )
    }
}
