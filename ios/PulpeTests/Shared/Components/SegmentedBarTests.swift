import CoreGraphics
@testable import Pulpe
import Testing

@MainActor
struct SegmentedBarTests {
    private let tip = DesignTokens.ProgressBar.minVisibleTip
    private let gap = DesignTokens.Spacing.xxs

    @Test("A month at 101 % still shows its ochre end")
    func restStaysVisible() {
        let widths = SegmentedBar.flushWidths(fractions: [0.999], total: 300)
        #expect(300 - gap - widths[0] >= tip)
    }

    @Test("A sliver of overrun inside the ink is drawn at its smallest visible width")
    func smallOverrunStaysVisible() {
        #expect(SegmentedBar.flushWidths(fractions: [0.6, 0.001], total: 300) == [180, tip])
    }

    @Test("A full bar fills its track and an empty segment draws nothing")
    func exactFractionsAreLeftAlone() {
        #expect(SegmentedBar.flushWidths(fractions: [1], total: 300) == [300])
        #expect(SegmentedBar.flushWidths(fractions: [0, 0.5], total: 300) == [0, 150])
    }

    @Test("A full month whose rounded shares fall just short of 1 keeps no green end")
    func roundingLeavesNoRest() {
        let widths = SegmentedBar.flushWidths(fractions: [0.9735, 0.0264999999999997], total: 300)
        #expect(abs(widths.reduce(0, +) - 300) < 0.01)
    }
}
