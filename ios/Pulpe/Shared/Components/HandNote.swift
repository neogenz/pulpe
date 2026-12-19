import SwiftUI

/// A few words written beside a figure, as if by hand (V2 `.hn`): Poppins medium, leaning back
/// three degrees, with an optional arrow drawn down to what it is about.
struct HandNote: View {
    let text: String
    var showsArrow = false
    /// The arrow hangs from the note's start instead of its end, to point back at what precedes it.
    var arrowLeads = false

    var body: some View {
        VStack(alignment: arrowLeads ? .leading : .trailing, spacing: -DesignTokens.HandMarks.noteArrowOverlap) {
            Text(text)
                .font(PulpeTypography.handNote)
                .foregroundStyle(Color.textPrimary)
                .lineLimit(1)
                .rotationEffect(DesignTokens.HandMarks.noteTilt, anchor: .bottomTrailing)
                .padding(
                    .leading,
                    arrowLeads && showsArrow ? DesignTokens.HandMarks.noteLeadingTextInset : DesignTokens.Spacing.none
                )
            if showsArrow {
                HandNoteArrow()
                    .stroke(
                        Color.textPrimary,
                        style: StrokeStyle(
                            lineWidth: DesignTokens.HandMarks.lineWidth, lineCap: .round, lineJoin: .round
                        )
                    )
                    .frame(
                        width: DesignTokens.HandMarks.noteArrowSize.width,
                        height: DesignTokens.HandMarks.noteArrowSize.height
                    )
                    .padding(
                        .trailing,
                        arrowLeads ? DesignTokens.Spacing.none : DesignTokens.HandMarks.noteArrowTrailingInset
                    )
                    .accessibilityHidden(true)
            }
        }
    }
}

/// The arrow of a note: one curve down and to the left, and its head (validated path, 40 × 44 box).
struct HandNoteArrow: Shape {
    func path(in rect: CGRect) -> Path {
        let unit = CGAffineTransform(translationX: rect.minX, y: rect.minY)
            .scaledBy(x: rect.width / 40, y: rect.height / 44)
        var path = Path()
        path.move(to: CGPoint(x: 30, y: 2))
        path.addCurve(to: CGPoint(x: 8, y: 36), control1: CGPoint(x: 33, y: 14), control2: CGPoint(x: 26, y: 28))
        path.move(to: CGPoint(x: 13.5, y: 28.9))
        path.addLine(to: CGPoint(x: 8, y: 36))
        path.addLine(to: CGPoint(x: 17, y: 36.6))
        return path.applying(unit)
    }
}

/// The arrow of « commence par là »: down the card's trailing side to its first row
/// (validated path, 40 × 52 box).
struct HandNoteDownArrow: Shape {
    func path(in rect: CGRect) -> Path {
        let unit = CGAffineTransform(translationX: rect.minX, y: rect.minY)
            .scaledBy(x: rect.width / 40, y: rect.height / 52)
        var path = Path()
        path.move(to: CGPoint(x: 30, y: 3))
        path.addCurve(to: CGPoint(x: 13, y: 42), control1: CGPoint(x: 36, y: 17), control2: CGPoint(x: 31, y: 33))
        path.move(to: CGPoint(x: 18.5, y: 31.5))
        path.addLine(to: CGPoint(x: 13, y: 42))
        path.addLine(to: CGPoint(x: 24.5, y: 43.5))
        return path.applying(unit)
    }
}

#Preview {
    HandNote(text: "pour 21 jours", showsArrow: true)
        .padding()
        .background(Color.appBackground)
}

extension View {
    /// Writes a note over a large figure: leaning over the page's top margin, its arrow beside the
    /// figure. At accessibility sizes the figure fills the row, so the note takes a line of its
    /// own and loses its arrow.
    func handNote(_ text: String?) -> some View {
        modifier(HandNoteOverFigure(text: text))
    }
}

private struct HandNoteOverFigure: ViewModifier {
    let text: String?

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    func body(content: Content) -> some View {
        if let text {
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .trailing, spacing: DesignTokens.Spacing.xs) {
                    HandNote(text: text)
                    content
                }
            } else {
                content.overlay(alignment: .topTrailing) {
                    HandNote(text: text, showsArrow: true)
                        .padding(.trailing, DesignTokens.HandMarks.noteTrailingInset)
                        .offset(y: -DesignTokens.HandMarks.noteLift)
                }
            }
        } else {
            content
        }
    }
}
