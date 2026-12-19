import SwiftUI

extension DesignTokens {
    /// Leading disc of a `TodoRow` (V2 `idisc`).
    enum TodoRow {
        static let disc: CGFloat = 36
    }

    /// « commence par là » and its arrow over the « À faire » card (V2 `.kb .hn`, `.kb .arr`),
    /// measured from the card's trailing edge and the top of the title.
    enum HomeTodoNote {
        static let textTrailing: CGFloat = 58
        static let textTop: CGFloat = 2
        static let arrowSize = CGSize(width: 40, height: 52)
        static let arrowTrailing: CGFloat = 14
        static let arrowTop: CGFloat = 4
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
        /// (V2 `Accueil-debut`); under and to the left mirrors the width.
        static let todayNoteAbove = CGSize(width: 20, height: -2)
        static let todayNoteBelow = CGSize(width: 5, height: 29)
        /// Below this room under where the dotted stroke lands, the end date goes above it.
        static let dateRoom: CGFloat = 24
        static let dateLift: CGFloat = 16
        /// A dot in this top share of the plot gets « aujourd'hui » under it, not above.
        static let todayNoteRoomRatio = 0.25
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
