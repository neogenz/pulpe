import SwiftUI

/// Asks whether to create a recovery key now (V2 board « Clé · consentement »): a centered
/// card over a dimmed screen. Replaces the former system alert. « Plus tard » is the only way
/// out besides accepting, as with the alert; the VoiceOver escape gesture maps to it.
struct RecoveryKeyConsentDialog: View {
    let isPresented: Bool
    let onAccept: () -> Void
    let onLater: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            if isPresented {
                Color.black.opacity(DesignTokens.Opacity.strong)
                    .ignoresSafeArea()
                    .transition(.opacity)
                    .accessibilityHidden(true)

                // At the largest text sizes the card is taller than the screen: it scrolls, or
                // « Plus tard » stays out of reach and the app cannot be opened.
                ViewThatFits(in: .vertical) {
                    card
                    ScrollView { card.frame(maxWidth: .infinity) }
                }
                .transition(reduceMotion
                    ? .opacity
                    : .scale(scale: DesignTokens.Entry.dialogEntranceScale).combined(with: .opacity))
            }
        }
        .animation(DesignTokens.Animation.smoothEaseOut, value: isPresented)
    }

    private var card: some View {
        VStack(spacing: DesignTokens.Spacing.md) {
            Image(systemName: "key.horizontal")
                .font(.system(size: DesignTokens.Entry.dialogIconGlyph, weight: .semibold))
                .foregroundStyle(Color.accentInk)
                .frame(width: DesignTokens.Entry.dialogIconDisc, height: DesignTokens.Entry.dialogIconDisc)
                .background(Color.accentWash, in: .circle)
                .accessibilityHidden(true)

            VStack(spacing: DesignTokens.Spacing.sm) {
                Text("Créer ta clé de récupération ?")
                    .font(PulpeTypography.cardTitle)
                    .keepsWordsWhole(in: AppLocale.string("Créer ta clé de récupération ?"))
                    .foregroundStyle(Color.textPrimary)
                    .accessibilityAddTraits(.isHeader)
                Text("""
                    Si tu oublies ton code, cette clé est le seul moyen de retrouver tes montants. \
                    Ça prend une minute.
                    """)
                    .font(PulpeTypography.stepSubtitle)
                    .foregroundStyle(Color.textSecondary)
            }
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)

            VStack(spacing: DesignTokens.Spacing.xs) {
                Button("Créer ma clé", action: onAccept)
                    .primaryButtonStyle()
                    .accessibilityIdentifier("recoveryConsentAccept")
                Button("Plus tard", action: onLater)
                    .tertiaryButtonStyle()
                    .accessibilityIdentifier("recoveryConsentLater")
            }
            .padding(.top, DesignTokens.Spacing.xs)
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
        .padding(.top, DesignTokens.Spacing.xl)
        .padding(.bottom, DesignTokens.Spacing.md)
        .frame(maxWidth: DesignTokens.Entry.dialogMaxWidth)
        .background {
            // On the card's shape alone: on the whole card, the texts and the button cast it too.
            RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.md)
                .fill(Color.dialogSurface)
                .shadow(DesignTokens.Shadow.elevated)
        }
        .padding(.horizontal, DesignTokens.Spacing.xxl)
        .accessibilityElement(children: .contain)
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape, onLater)
    }
}

#Preview {
    Color.surface.overlay {
        RecoveryKeyConsentDialog(isPresented: true, onAccept: {}, onLater: {})
    }
}
