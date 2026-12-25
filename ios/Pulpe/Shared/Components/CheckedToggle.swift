import SwiftUI

struct CheckedToggle: View {
    @Binding var isOn: Bool
    let tintColor: Color
    var style: FormRowStyle = .standalone

    var body: some View {
        switch style {
        case .standalone:
            toggle
                .padding(DesignTokens.Spacing.lg)
                .background(Color.inputBackgroundSoft)
                .clipShape(.rect(cornerRadius: DesignTokens.CornerRadius.md))
        case .row:
            // Its subtitle wraps on a narrow card: the padding keeps the text off the card's
            // edge, where the one-line rows around it only need their minimum height.
            toggle
                .padding(.vertical, DesignTokens.Spacing.md)
                .frame(minHeight: DesignTokens.ListRow.formRowHeight)
        }
    }

    private var toggle: some View {
        // Le contrôle énonce un fait sur l'argent, il ne demande pas une action :
        // « Pointer » se lisait comme un bouton. Les mots courants des planches V2
        // se passent de glose, là où « Déjà pointé » en demandait une.
        // Le libellé visible sert aussi de nom accessible — un override ici
        // repartirait à la dérive au premier changement de copie.
        Toggle(isOn: $isOn) {
            Text("Déjà sur mon compte")
                .font(PulpeTypography.bodyLarge)
        }
        .tint(tintColor)
        .accessibilityValue(isOn ? "Pointé" : "À pointer")
    }
}
