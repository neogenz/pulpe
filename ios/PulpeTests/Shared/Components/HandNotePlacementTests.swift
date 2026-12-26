import CoreGraphics
@testable import Pulpe
import Testing

/// The hand-drawn arrow points at the figure, whatever its width: it used to end in the void beside a short one.
struct HandNotePlacementTests {
    private typealias Tokens = DesignTokens.HandMarks
    private let rowWidth: CGFloat = 362

    /// Where « CHF » ends for 45, 1’357.20 and 12’345.60, about.
    @Test("The arrow ends just past the currency", arguments: [CGFloat(110), 226, 270])
    func arrowFollowsTheFigure(figureEnd: CGFloat) {
        let placement = HandNotePlacement(figureEnd: figureEnd, rowWidth: rowWidth)
        #expect(placement.arrowTip == figureEnd + Tokens.noteTipGap)
        #expect(placement.textEnd > placement.arrowTip)
    }

    @Test("A figure as wide as the row keeps the arrow and the words inside it")
    func longFigureStaysInTheRow() {
        let placement = HandNotePlacement(figureEnd: rowWidth, rowWidth: rowWidth)
        #expect(placement.arrowTip + Tokens.noteTailReach <= rowWidth)
        #expect(placement.textEnd <= rowWidth)
        #expect(placement.textEnd >= placement.arrowTip + Tokens.noteTailReach)
    }
}
