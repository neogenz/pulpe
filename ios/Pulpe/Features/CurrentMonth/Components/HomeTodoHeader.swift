import SwiftUI

/// « À faire » over the Home's action card, with « commence par là » written beside it, its arrow
/// leaving the words for the card's first row. The note is decoration: VoiceOver reads the
/// heading alone.
struct HomeTodoHeader: View {
    /// Off when the card holds no row to act on (only last month's recap): nothing to start by.
    var showsNote = true

    var body: some View {
        // A long title or a large text size leaves no room beside it: the note then steps
        // aside rather than writing over « Zu erledigen ».
        ViewThatFits(in: .horizontal) {
            if showsNote {
                HStack(alignment: .top, spacing: DesignTokens.Spacing.none) {
                    title
                    Spacer(minLength: DesignTokens.Spacing.lg)
                    HandNote(text: AppLocale.string("commence par là"), showsArrow: true)
                        .padding(.trailing, DesignTokens.Spacing.xs)
                        .offset(y: -DesignTokens.HandMarks.noteHeaderLift)
                        // The arrow hangs over the card without pushing it down.
                        .frame(height: 0, alignment: .top)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
            }
            title.frame(maxWidth: .infinity, alignment: .leading)
        }
        // Drawn over the card that follows, never under it.
        .zIndex(1)
    }

    private var title: some View {
        Text("À faire")
            .font(PulpeTypography.sectionTitle)
            .foregroundStyle(Color.textPrimary)
            .accessibilityAddTraits(.isHeader)
            .padding(.leading, DesignTokens.Spacing.xs)
    }
}
