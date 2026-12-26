import SwiftUI

// Split out of `DesignTokens.swift` to keep that file under the 500-line lint ceiling.
extension DesignTokens {
    /// The hand-drawn tick of a pointed row.
    enum HandMarks {
        /// Pen width of the tick.
        static let lineWidth: CGFloat = 2
        /// The tick is drawn a little smaller than the 28pt pointing circle it replaces.
        static let tickSize: CGFloat = 26
        /// The tick alone, where it teaches the gesture (V2 « Une dernière chose »).
        static let tickLessonSize: CGFloat = 32
        /// A note written beside a figure leans back, as a pen does.
        static let noteTilt: Angle = .degrees(-3)
        /// Arrow drawn from a note down to its figure.
        static let noteArrowSize = CGSize(width: 40, height: 44)
        /// Its tip, from the leading edge of that box.
        static let noteArrowTipInset: CGFloat = 8
        /// The arrow starts this far above the top of its figure; the words sit over it.
        static let noteArrowLift: CGFloat = 6
        /// Air between the currency and the tip.
        static let noteTipGap: CGFloat = 10
        /// How far right of the tip the arrow's tail goes, then the end of the words.
        static let noteTailReach: CGFloat = 24
        static let noteTextReach: CGFloat = 68
        /// Beside a long figure, the words end this far before the trailing edge of its row.
        static let noteTrailingInset: CGFloat = 18
        /// Beside « À faire » the note rises this far above the title, so its arrow ends in the
        /// card over the first row's words, never on them.
        static let noteHeaderLift: CGFloat = 10
        /// The arrow starts under the note, this much further from the trailing edge.
        static let noteArrowTrailingInset: CGFloat = 36
        /// Air between the words and the arrow's tail, so it never reads as the leg of a « p » or a « j ».
        static let noteArrowGap: CGFloat = 3
        /// A note whose arrow points back to what was just typed (« enchanté » after the first
        /// name) starts its text this far into the arrow's box, and its arrow this far past the text.
        static let noteLeadingTextInset: CGFloat = 25
        static let noteLeadingGap: CGFloat = 10
    }

    /// The highlighter pass behind a figure, in fractions of the font size (V2 `.mk`).
    enum Highlight {
        /// Height of the band.
        static let height: CGFloat = 0.92
        /// The band reaches this far past each side of the text.
        static let overhang: CGFloat = 0.16
        /// Of that overhang, what the layout makes room for; the rest bleeds over its neighbours.
        static let layoutOverhang: CGFloat = 0.08
        /// Top of the band above the baseline.
        static let aboveBaseline: CGFloat = 0.78
        /// The pass is drawn on a slight slope, never ruled straight.
        static let slope: CGFloat = 0.061
        /// Corner radii: a felt tip never lifts twice the same way.
        static let corners = RectangleCornerRadii(
            topLeading: 0.12, bottomLeading: 0.06, bottomTrailing: 0.1, topTrailing: 0.08
        )
    }

    /// The month's figure (V2 `.m-num.m-xl`): units, cents a little over half their size, currency.
    enum HeroAmount {
        static let unitsSize: CGFloat = 60
        static let centsSize: CGFloat = 32
        static let currencySize: CGFloat = 16
        static let unitsTracking: CGFloat = -2.8
        static let centsTracking: CGFloat = -1.2
        /// Gap between the figure and its currency.
        static let currencyGap: CGFloat = 10
        /// Room above the figure for the note that leans over it.
        static let pageTopInset: CGFloat = 41
        /// Share of the units size trimmed above and below the figure: Poppins lays a line out
        /// 1.4em tall, the board 1.05em, so the figure sat 10pt too far from what surrounds it.
        static let lineBoxTrim: CGFloat = 0.175
        /// The Home's figure (V2 `.k1 .num`), larger than the month's.
        static let homeUnitsSize: CGFloat = 78
        static let homeCentsSize: CGFloat = 40
        static let homeCurrencySize: CGFloat = 20
        static let homeUnitsTracking: CGFloat = -3.6
        static let homeCentsTracking: CGFloat = -1.6
        static let homeCurrencyGap: CGFloat = 8
        /// The figure typed in a sheet (V2 `hero-num`).
        static let sheetUnitsSize: CGFloat = 52
        /// A settled figure (V2 `.big-num`): a goal reached, paused or late.
        static let compactUnitsSize: CGFloat = 36
        static let compactTracking: CGFloat = -1.7
        static let compactCentsSize: CGFloat = 20
        static let compactCentsTracking: CGFloat = -0.8
        static let compactCurrencyGap: CGFloat = 4
    }
}

extension DesignTokens.Checkbox {
    /// How far the 44pt touch area of a pointing circle reaches past its 28pt drawing on each side.
    /// A month row lays the circle out at its drawn size (V2 `check`: text 12pt after it) and lets
    /// the touch area overhang into the margins.
    static let touchOverhang: CGFloat = (DesignTokens.TapTarget.minimum - size) / 2
}
