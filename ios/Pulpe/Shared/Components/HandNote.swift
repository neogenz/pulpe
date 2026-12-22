import SwiftUI

/// A few words written beside a figure, as if by hand (V2 `.hn`): Poppins medium, leaning back
/// three degrees, with an optional arrow drawn down to what it is about.
struct HandNote: View {
    let text: String
    var showsArrow = false
    /// The arrow hangs from the note's start instead of its end, to point back at what precedes it.
    var arrowLeads = false

    var body: some View {
        VStack(alignment: arrowLeads ? .leading : .trailing, spacing: DesignTokens.HandMarks.noteArrowGap) {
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
                DrawnNoteArrow()
                    .padding(
                        .trailing,
                        arrowLeads ? DesignTokens.Spacing.none : DesignTokens.HandMarks.noteArrowTrailingInset
                    )
            }
        }
    }
}

private struct DrawnNoteArrow: View {
    var body: some View {
        HandNoteArrow()
            .stroke(
                Color.textPrimary,
                style: StrokeStyle(lineWidth: DesignTokens.HandMarks.lineWidth, lineCap: .round, lineJoin: .round)
            )
            .frame(
                width: DesignTokens.HandMarks.noteArrowSize.width,
                height: DesignTokens.HandMarks.noteArrowSize.height
            )
            .accessibilityHidden(true)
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
                content
                    .alignmentGuide(.noteArrowTip) { row in
                        HandNotePlacement(figureEnd: row[.figureEnd], rowWidth: row.width).arrowTip
                    }
                    .alignmentGuide(.noteTextEnd) { row in
                        HandNotePlacement(figureEnd: row[.figureEnd], rowWidth: row.width).textEnd
                    }
                    .overlay(alignment: Alignment(horizontal: .noteArrowTip, vertical: .top)) {
                        DrawnNoteArrow()
                            .alignmentGuide(.noteArrowTip) { _ in DesignTokens.HandMarks.noteArrowTipInset }
                            .offset(y: -DesignTokens.HandMarks.noteArrowLift)
                    }
                    .overlay(alignment: Alignment(horizontal: .noteTextEnd, vertical: .top)) {
                        HandNote(text: text)
                            .fixedSize()
                            .alignmentGuide(.noteTextEnd) { $0[.trailing] }
                            .alignmentGuide(.top) { $0[.bottom] }
                            .offset(y: -DesignTokens.HandMarks.noteArrowLift - DesignTokens.HandMarks.noteArrowGap)
                    }
            }
        } else {
            content
        }
    }
}

/// Where the note goes on the row of its figure: the arrow ends just past the currency, and the words
/// follow it, held inside the row when the figure is long.
struct HandNotePlacement {
    let figureEnd: CGFloat
    let rowWidth: CGFloat

    private typealias Tokens = DesignTokens.HandMarks

    var arrowTip: CGFloat {
        min(figureEnd + Tokens.noteTipGap, rowWidth - Tokens.noteTailReach)
    }

    /// Never short of the arrow's tail, which leaves from under the words.
    var textEnd: CGFloat {
        min(arrowTip + Tokens.noteTextReach, max(rowWidth - Tokens.noteTrailingInset, arrowTip + Tokens.noteTailReach))
    }
}

extension HorizontalAlignment {
    private enum FigureEnd: AlignmentID {
        static func defaultValue(in context: ViewDimensions) -> CGFloat { context[.trailing] }
    }
    private enum NoteArrowTip: AlignmentID {
        static func defaultValue(in context: ViewDimensions) -> CGFloat { context[.trailing] }
    }
    private enum NoteTextEnd: AlignmentID {
        static func defaultValue(in context: ViewDimensions) -> CGFloat { context[.trailing] }
    }

    /// The end of a large figure, currency included.
    static let figureEnd = HorizontalAlignment(FigureEnd.self)
    fileprivate static let noteArrowTip = HorizontalAlignment(NoteArrowTip.self)
    fileprivate static let noteTextEnd = HorizontalAlignment(NoteTextEnd.self)
}
