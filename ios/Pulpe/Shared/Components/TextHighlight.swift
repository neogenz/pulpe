import SwiftUI
import UIKit

/// A highlighter pass behind one line of text (V2 `.mk`): a band 92 % of the font's size, sat on
/// the baseline, reaching a little past both ends, its top-leading and bottom-trailing corners
/// clipped by the slope of the felt tip. Hidden from VoiceOver: it marks, it does not speak.
///
/// The band is sized from the text as laid out, so it follows a figure that `minimumScaleFactor`
/// shrinks. `fontName` names the face of the largest run, whose metrics place the baseline.
private struct TextHighlightModifier: ViewModifier {
    let fontName: String
    let isActive: Bool
    /// The font's nominal size, scaled with the text style, for the room the layout makes.
    @ScaledMetric private var nominalSize: CGFloat

    init(fontName: String, fontSize: CGFloat, relativeTo style: Font.TextStyle, isActive: Bool) {
        self.fontName = fontName
        self.isActive = isActive
        _nominalSize = ScaledMetric(wrappedValue: fontSize, relativeTo: style)
    }

    func body(content: Content) -> some View {
        content
            .padding(.horizontal, isActive ? nominalSize * DesignTokens.Highlight.layoutOverhang : 0)
            .background(alignment: .topLeading) {
                if isActive {
                    GeometryReader { proxy in band(in: proxy.size) }
                        .accessibilityHidden(true)
                }
            }
    }

    private func band(in size: CGSize) -> some View {
        let face = UIFont(name: fontName, size: 100)
        let lineHeight = face.map { $0.lineHeight / 100 } ?? 1
        let ascender = face.map { $0.ascender / 100 } ?? 1
        // The laid-out line height over the face's own line height is the size it was drawn at.
        let em = size.height / lineHeight
        let bleed = em * (DesignTokens.Highlight.overhang - DesignTokens.Highlight.layoutOverhang)
        return HighlightBand(em: em)
            .fill(Color.highlight)
            .frame(width: size.width + 2 * bleed, height: em * DesignTokens.Highlight.height)
            .offset(x: -bleed, y: em * (ascender - DesignTokens.Highlight.aboveBaseline))
    }
}

/// The band's outline: a rectangle whose top-leading and bottom-trailing corners the slope of the
/// pen cuts, then rounded unevenly.
struct HighlightBand: Shape {
    let em: CGFloat

    func path(in rect: CGRect) -> Path {
        let cut = rect.height * DesignTokens.Highlight.slope
        let run = cut / DesignTokens.Highlight.slope
        var slanted = Path()
        slanted.move(to: CGPoint(x: rect.minX, y: rect.minY + cut))
        slanted.addLine(to: CGPoint(x: rect.minX + run, y: rect.minY))
        slanted.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        slanted.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - cut))
        slanted.addLine(to: CGPoint(x: rect.maxX - run, y: rect.maxY))
        slanted.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        slanted.closeSubpath()
        let corners = DesignTokens.Highlight.corners
        let rounded = UnevenRoundedRectangle(
            topLeadingRadius: em * corners.topLeading,
            bottomLeadingRadius: em * corners.bottomLeading,
            bottomTrailingRadius: em * corners.bottomTrailing,
            topTrailingRadius: em * corners.topTrailing
        ).path(in: rect)
        return slanted.intersection(rounded)
    }
}

extension View {
    /// Draws the highlighter pass behind this one-line text when `isActive`.
    func textHighlight(
        fontName: String,
        fontSize: CGFloat,
        relativeTo style: Font.TextStyle,
        isActive: Bool = true
    ) -> some View {
        modifier(TextHighlightModifier(fontName: fontName, fontSize: fontSize, relativeTo: style, isActive: isActive))
    }
}

/// Marks the run of a sentence the highlighter passes behind.
struct HighlightedRun: TextAttribute {}

extension Text {
    /// A translated sentence whose `**marked**` run is handed to the highlighter instead of being
    /// set bold. The sentence stays one catalog entry in every language; only its drawing is split.
    /// `marked` styles that run apart from the rest, as a figure set in its own face.
    init(highlighting sentence: AttributedString, marked: (Text) -> Text = { $0 }) {
        self = sentence.runs.reduce(Text(verbatim: "")) { text, run in
            var piece = AttributedString(sentence[run.range])
            let isMarked = run.inlinePresentationIntent?.contains(.stronglyEmphasized) == true
            piece.inlinePresentationIntent = nil
            return text + (isMarked ? marked(Text(piece)).customAttribute(HighlightedRun()) : Text(piece))
        }
    }
}

/// Draws one highlighter band per line behind the runs of a `Text(highlighting:)`, so the band
/// follows the marked words when they wrap. `fontName` names the face that places the baseline.
struct TextHighlightRenderer: TextRenderer {
    let fontName: String
    var isActive = true

    func draw(layout: Text.Layout, in context: inout GraphicsContext) {
        let ascender = UIFont(name: fontName, size: 100).map { $0.ascender / 100 } ?? 1
        for line in layout where isActive {
            let marked = line.filter { $0[HighlightedRun.self] != nil }
            guard let first = marked.first else { continue }
            let bounds = marked.dropFirst().reduce(first.typographicBounds.rect) {
                $0.union($1.typographicBounds.rect)
            }
            let em = first.typographicBounds.ascent / ascender
            let baseline = bounds.minY + first.typographicBounds.ascent
            let bleed = em * DesignTokens.Highlight.overhang
            let band = CGRect(
                x: bounds.minX - bleed,
                y: baseline - em * DesignTokens.Highlight.aboveBaseline,
                width: bounds.width + 2 * bleed,
                height: em * DesignTokens.Highlight.height
            )
            context.fill(HighlightBand(em: em).path(in: band), with: .color(Color.highlight))
        }
        for line in layout {
            context.draw(line)
        }
    }
}
