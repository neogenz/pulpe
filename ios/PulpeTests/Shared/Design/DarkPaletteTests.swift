@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// The night colours the nine validated dark boards paint, read from each element's computed
/// style: a card is `#1A1816`, the selected segment `#4A4640` with no shadow.
struct DarkPaletteTests {
    private static func darkRGBA(_ color: Color) -> [Int] {
        let resolved = UIColor(color).resolvedColor(with: UITraitCollection(userInterfaceStyle: .dark))
        var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
        resolved.getRed(&red, green: &green, blue: &blue, alpha: &alpha)
        return [red, green, blue, alpha].map { Int(($0 * 255).rounded()) }
    }

    @Test func card_dark_matchesBoard() {
        #expect(Self.darkRGBA(.surfaceContainerLowest) == [0x1A, 0x18, 0x16, 255])
    }

    @Test func selectedSegment_dark_matchesBoard() {
        #expect(Self.darkRGBA(.segmentThumb) == [0x4A, 0x46, 0x40, 255])
    }

    @Test func dialog_dark_standsOutFromTheDimmedPaper() {
        #expect(Self.darkRGBA(.dialogSurface) == [0x1A, 0x18, 0x16, 255])
    }

    /// The launch screen names this asset; without it iOS paints system grey before the paper.
    @Test func launchScreen_dark_isPaper() throws {
        let color = try #require(UIColor(named: "LaunchScreenBackground"))
        #expect(Self.darkRGBA(Color(uiColor: color)) == [0x12, 0x16, 0x11, 255])
    }

    @Test func selectedSegmentShadow_dark_isNone() {
        #expect(Self.darkRGBA(DesignTokens.Shadow.segmentThumb.color)[3] == 0)
    }
}
