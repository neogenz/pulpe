import SwiftUI

/// The eye and the avatar at the trailing end of a tab's bar (V2 `.grp`): two 44pt rounds 8pt
/// apart. The avatar opens « Mon compte » on the stack of the tab on screen. Put it in its own
/// `ToolbarItem` with `sharedBackgroundHiddenWhereAvailable()`: shared glass would wrap the pair
/// in one wider capsule and push a title in the middle off centre.
struct TabBarAccountItems: View {
    /// The eye has nothing to hide until the tab shows amounts.
    var showsAmountsToggle = true

    @Environment(AppState.self) private var appState

    var body: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            if showsAmountsToggle {
                AmountsVisibilityToggle()
            }
            Button {
                appState.pushOnActiveStack(AccountDestination.account)
            } label: {
                ProfileAvatar(
                    firstName: appState.currentUser?.firstName,
                    email: appState.currentUser?.email,
                    avatarUrl: appState.currentUser?.avatarUrl,
                    diameter: DesignTokens.TapTarget.minimum,
                    background: .accentWash,
                    foreground: .accentInk,
                    font: PulpeTypography.avatarInitial
                )
            }
            .plainPressedButtonStyle()
            .contentShape(Circle())
            .accessibilityLabel("Mon compte")
            .accessibilityIdentifier("homeAccountButton")
        }
    }
}

/// The eye: a 44pt round of glass, open while the amounts show; once hidden it turns slashed on
/// the accent wash, so the masked state reads from across the screen (V2 `.gbtn`, `Accueil-masque`).
private struct AmountsVisibilityToggle: View {
    @Environment(UIPreferencesState.self) private var uiPreferences

    var body: some View {
        let hidden = uiPreferences.amountsHidden
        Button {
            uiPreferences.toggleAmountsVisibility()
        } label: {
            Image(systemName: hidden ? "eye.slash" : "eye")
                .font(.system(size: DesignTokens.HomeHero.barGlyph))
                // The bar draws its glyphs at the large scale; the board's eye is body-sized.
                .imageScale(.medium)
                .contentTransition(.symbolEffect(.replace))
                .foregroundStyle(hidden ? Color.accentInk : Color.textPrimary)
                .frame(width: DesignTokens.TapTarget.minimum, height: DesignTokens.TapTarget.minimum)
                .background { if hidden { Circle().fill(Color.accentWash) } }
                .glassCapsuleBackground()
        }
        .iconButtonStyle()
        .sensoryFeedback(.selection, trigger: hidden)
        .accessibilityLabel(hidden ? "Afficher les montants" : "Masquer les montants")
        .accessibilityIdentifier("homeAmountsToggle")
    }
}
