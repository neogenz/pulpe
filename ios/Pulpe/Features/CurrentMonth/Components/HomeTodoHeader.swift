import SwiftUI

/// « À faire » over the Home's action card, with « commence par là » written beside it and its
/// arrow drawn down onto the card's first row (V2 `.kb`). The note is decoration: VoiceOver
/// reads the heading alone.
struct HomeTodoHeader: View {
    /// Off when the card holds no row to act on (only last month's recap): nothing to start by.
    var showsNote = true

    var body: some View {
        // A long title or a large text size leaves no room beside it: the note then steps
        // aside rather than writing over « Zu erledigen ».
        ViewThatFits(in: .horizontal) {
            if showsNote {
                HStack(spacing: DesignTokens.Spacing.lg) {
                    title
                    noteText.padding(.trailing, DesignTokens.HomeTodoNote.textTrailing).hidden()
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .overlay(alignment: .topTrailing) { note }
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

    private var noteText: some View {
        Text("commence par là")
            .font(PulpeTypography.handNote)
            .lineLimit(1)
            .accessibilityHidden(true)
    }

    private var note: some View {
        ZStack(alignment: .topTrailing) {
            noteText
                .foregroundStyle(Color.textPrimary)
                .rotationEffect(DesignTokens.HandMarks.noteTilt)
                .padding(.trailing, DesignTokens.HomeTodoNote.textTrailing)
                .padding(.top, DesignTokens.HomeTodoNote.textTop)
            HandNoteDownArrow()
                .stroke(
                    Color.textPrimary,
                    style: StrokeStyle(
                        lineWidth: DesignTokens.HandMarks.lineWidth, lineCap: .round, lineJoin: .round
                    )
                )
                .frame(
                    width: DesignTokens.HomeTodoNote.arrowSize.width,
                    height: DesignTokens.HomeTodoNote.arrowSize.height
                )
                .padding(.trailing, DesignTokens.HomeTodoNote.arrowTrailing)
                .padding(.top, DesignTokens.HomeTodoNote.arrowTop)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
    }
}
