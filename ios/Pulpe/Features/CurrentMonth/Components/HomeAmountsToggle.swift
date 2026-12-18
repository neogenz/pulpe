import SwiftUI

/// The eye in the Home bar: a 44pt round of glass, open while the amounts show; once hidden it
/// turns slashed on the accent wash, so the masked state reads from across the screen
/// (V2 `.gbtn`, `Accueil-masque`).
struct HomeAmountsToggle: View {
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
