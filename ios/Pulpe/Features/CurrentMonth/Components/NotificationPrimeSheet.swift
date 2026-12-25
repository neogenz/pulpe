import SwiftUI

/// Value-framed pre-permission sheet, shown once after the user's first real
/// "pointer". It sells the single concrete benefit before triggering the OS prompt —
/// iOS grants exactly one system prompt, so we never fire it cold: a user who taps
/// "Plus tard" simply never sees the OS dialog, keeping that one shot intact.
struct NotificationPrimeSheet: View {
    /// Called when the user taps "Activer" — the caller triggers the real OS prompt
    /// and schedules the reminder. The sheet dismisses itself either way.
    let onEnable: () -> Void

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.xl) {
            ViewThatFits(in: .vertical) {
                VStack(spacing: DesignTokens.Spacing.xl) {
                    Spacer(minLength: 0)
                    pitch
                    Spacer(minLength: 0)
                }
                ScrollView {
                    pitch.frame(maxWidth: .infinity)
                }
                .scrollBounceBehavior(.basedOnSize)
            }

            VStack(spacing: DesignTokens.Spacing.sm) {
                Button("Activer les rappels") {
                    onEnable()
                    dismiss()
                }
                .primaryButtonStyle()

                Button("Plus tard") { dismiss() }
                    .sheetDismissLinkStyle()
            }
            // The labels whole first: the text scrolls in what is left.
            .layoutPriority(1)
        }
        .padding(DesignTokens.Spacing.xl)
        .standardSheetPresentation(detents: [.medium, .large])
    }

    private var pitch: some View {
        VStack(spacing: DesignTokens.Spacing.compactGap) {
            Image(systemName: "bell")
                .font(.system(size: DesignTokens.Control.emptyGlyph, weight: .regular))
                .foregroundStyle(Color.accentInk)
                .frame(width: DesignTokens.IconSize.statusDisc, height: DesignTokens.IconSize.statusDisc)
                .background(Color.accentWash, in: Circle())
                .accessibilityHidden(true)

            Text("Je te fais signe ?")
                .font(PulpeTypography.statusTitle)
                .foregroundStyle(Color.textPrimary)
                .multilineTextAlignment(.center)
                .accessibilityAddTraits(.isHeader)

            Text("Le lundi matin, le récap de ta semaine. Le jour de paie, ton nouveau mois.")
                .font(PulpeTypography.bodyLarge)
                .foregroundStyle(Color.textSecondary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, DesignTokens.Spacing.xxl)
        }
    }
}

#Preview {
    Color.clear
        .sheet(isPresented: .constant(true)) {
            NotificationPrimeSheet(onEnable: {})
        }
}
