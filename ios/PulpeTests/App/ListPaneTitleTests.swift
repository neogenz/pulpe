import CoreGraphics
@testable import Pulpe
import Testing

struct ListPaneTitleTests {
    /// Centred on the bar's buttons, 50pt down, instead of 32pt.
    @Test func heldSideways_theTitleComesDownToTheBar() {
        #expect(ListPaneTitle.drop(listTopInset: 0, detailTopInset: 82, lineHeight: 48) == 18)
    }

    /// The list starts under the status bar there: its title is already below the page's buttons.
    @Test func upright_theTitleStaysWhereItIs() {
        #expect(ListPaneTitle.drop(listTopInset: 62, detailTopInset: 116, lineHeight: 48) == 0)
    }

    @Test func aVeryLargeTitleNeverMovesUp() {
        #expect(ListPaneTitle.drop(listTopInset: 0, detailTopInset: 82, lineHeight: 120) == 0)
    }
}
