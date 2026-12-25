import SwiftUI

extension DesignTokens {
    /// Leading disc of a `TodoRow` (V2 `idisc`).
    enum TodoRow {
        static let disc: CGFloat = 36
    }

    /// The Home's top, flat on the paper (V2 `.k1 .hero`, `.k1 .edge`).
    enum HomeHero {
        /// Room between the bar and the figure.
        static let topInset: CGFloat = 20
        static let noteGap: CGFloat = 10
        static let sentenceGap: CGFloat = 12
        static let coverGap: CGFloat = 14
        /// Room between the curve and « À faire ».
        static let todoGap: CGFloat = 20
        /// The eye in the bar inside its 44pt round: about 18pt wide, as drawn (V2 `.gbtn`).
        static let barGlyph: CGFloat = 15
    }

    /// The accueil's left pane on the open iPhone Duo.
    enum HomePane {
        /// The bar over the pane, and the row of 44pt buttons at its top the title is level with.
        static let barHeight: CGFloat = 54
        static let titleHeight: CGFloat = 44
        /// Like the bar it is level with, the title stops growing here.
        static let largestTitle: DynamicTypeSize = .xxxLarge
        static let sentenceGap: CGFloat = 26
        /// « Le calcul » reads 16pt under the sentence: its 44pt row brings the other twelve.
        static let linkGap: CGFloat = 4
        static let chartHeightRatio: CGFloat = 0.32
        static let chartMaxHeight: CGFloat = 240
        static let dateBottomInset: CGFloat = 30
    }

    /// The Home curve, edge to edge under the figure (V2 `svg.edge`, 390 × 150).
    enum HomeChart {
        static let height: CGFloat = 150
        /// Largest text the plot's notes take: the plot keeps its 150pt, so bigger text would
        /// write « aujourd'hui » over the pay-day date.
        static let largestText: DynamicTypeSize = .xxxLarge
        /// Share of the plot left empty above the opening amount (10 of 150).
        static let topSlackRatio = 10.0 / 140.0
        static let lineWidth: CGFloat = 4.2
        /// Area of today's dot, 9pt across.
        static let dotArea: CGFloat = 64
        static let trendWidth: CGFloat = 2.4
        /// A dot every ten points, as a felt pen dabbed along a ruler.
        static let trendDash: [CGFloat] = [1, 9]
        /// The two dates sit this far inside the left and right edges, and above the bottom.
        static let dateInset: CGFloat = 16
        static let dateBottomInset: CGFloat = 8
        /// Where « aujourd'hui » sits from the dot's edge, above it (V2 `Main`) or under it
        /// (V2 `Accueil-debut`).
        static let todayNoteAbove = CGSize(width: 20, height: -2)
        static let todayNoteBelow = CGSize(width: 5, height: 29)
        /// Late in the period, closer under the stroke: lower, the words met the end date once it
        /// is lifted over the dotted stroke's landing.
        static let todayNoteBelowLate = CGSize(width: 0, height: 10)
        /// Past this share of the period, the words to the right of the dot meet the end date or
        /// leave a 375pt screen.
        static let todayNoteLateRatio = 0.5
        /// Then, over a low dot, they end at most where the end date does, high enough to clear it.
        static let todayNoteLate = CGSize(width: 0, height: -40)
        /// Where the chart itself lays the words, from the dot's centre: its radius, then a small gap.
        static let todayNoteStandoff: CGFloat = 9
        /// Between the end date and a stroke, over or under it: enough to clear the dot too.
        static let dateGap: CGFloat = 6
        /// A dot in this top share of the plot gets « aujourd'hui » under it, not above.
        static let todayNoteRoomRatio = 0.25
        /// Late in the period, how far down the dot can be and still leave the note room between
        /// it and the end date.
        static let todayNoteLateRoomRatio = 0.45
        /// Tallest line the end date takes under `largestText`.
        static let dateLine: CGFloat = 24
    }
}

extension DesignTokens.IconSize {
    /// Disc heading a status card (empty month, recap).
    static let statusDisc: CGFloat = 56
}

extension DesignTokens.Control {
    /// Disc of a status shown in a sheet (optional update, feedback).
    static let statusDiscCompact: CGFloat = 64
    /// Glyph-to-disc ratio of a status disc (full-screen or compact).
    static let statusGlyphRatio: CGFloat = 0.4
    /// Glyph inside the empty-state disc.
    static let emptyGlyph: CGFloat = 26
}
