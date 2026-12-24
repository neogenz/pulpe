import SwiftUI

/// The small chip that states a fact on a row or a tile (V2 `.tag`: « Par défaut », « Rien de prévu »,
/// « Hors total »). Read-only: it never takes a tap, so it stays smaller than a `PulpeChip`.
struct FactChip: View {
    enum Tone {
        case neutral
        /// What the app picks by itself (« Par défaut »).
        case accent
        /// Money past its limit (« Découvert »), never a mere particularity.
        case over
    }

    let label: String
    var tone: Tone = .neutral

    var body: some View {
        Text(label)
            .font(PulpeTypography.captionSemibold)
            .foregroundStyle(foreground)
            // Wraps in a narrow tile rather than losing the word that says what happened.
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, DesignTokens.Spacing.sm)
            .padding(.vertical, DesignTokens.Spacing.xxs)
            // A capsule on one line; on several, a true capsule's round ends would cut into the words.
            .background(surface, in: .rect(cornerRadius: DesignTokens.CornerRadius.surface))
    }

    private var foreground: Color {
        switch tone {
        case .neutral: .textSecondary
        case .accent: .accentInk
        case .over: .financialOverBudget
        }
    }

    private var surface: Color {
        switch tone {
        case .neutral: .sunk
        case .accent: .accentWash
        case .over: .overWash
        }
    }
}

#Preview {
    HStack {
        FactChip(label: "Hors total")
        FactChip(label: "Par défaut", tone: .accent)
        FactChip(label: "Découvert", tone: .over)
    }
    .padding()
    .background(Color.surface)
}
