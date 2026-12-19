import CoreGraphics
@testable import Pulpe
import SwiftUI
import Testing

@Suite("SegmentedPickerLabel")
@MainActor
struct SegmentedPickerLabelTests {
    // A 375pt phone less a sheet's margins (`SheetFormContainer`), then less a `FormCard`'s padding.
    private let sheetWidth: CGFloat = 375 - 2 * DesignTokens.Spacing.xl
    private var cardWidth: CGFloat { sheetWidth - 2 * DesignTokens.Spacing.lg }

    @Test func check_onEachOption_drawnOnTheChosenOneOnly() {
        // An empty label leaves only the check to draw.
        #expect(inkedPixels(isSelected: true) > 0)
        #expect(inkedPixels(isSelected: false) == 0)
    }

    @Test func checkPlace_onEachOption_keptSoTheLabelDoesNotMove() {
        #expect(size(isSelected: true) == size(isSelected: false))
    }

    @Test func segments_sideBySide_onlyWhileEveryLabelFitsAtFullSize() {
        let owning = ["Was ich habe", "Was ich schulde"]
        #expect(!isStacked(owning, width: sheetWidth, size: .large))
        #expect(isStacked(owning, width: sheetWidth, size: .xxxLarge))
        #expect(!isStacked(["2025", "2026", "2027"], width: sheetWidth, size: .xxxLarge))
    }

    @Test func savingsOrigins_frenchSideBySideInTheBudgetCard_otherwiseStacked() {
        // The budget sheet asks it inside a card. The segment labels are the French
        // catalog keys, so the other languages come from the same catalog, where
        // « Zurückzulegen », « To put back » and « Da rimettere » have no shorter word.
        let french = SavingsOrigin.allCases.map(\.segmentLabel)
        #expect(!isStacked(french, width: cardWidth, size: .large))
        #expect(isStacked(french, width: cardWidth, size: .xxxLarge))
        for language in [SupportedLocale.de, .en, .it] {
            let labels = french.map {
                AppLocale.string(String.LocalizationValue($0), locale: AppLocale.uiLocale(for: language))
            }
            #expect(isStacked(labels, width: cardWidth, size: .large), "\(language)")
        }
    }

    private func isStacked(_ labels: [String], width: CGFloat, size: DynamicTypeSize) -> Bool {
        let picker = SegmentedPicker(selection: .constant(labels[0]), title: nil, options: labels) {
            Text(verbatim: $0)
        }
        let height = ImageRenderer(content: picker.frame(width: width).dynamicTypeSize(size)).cgImage?.height ?? 0
        return CGFloat(height) > 2 * DesignTokens.FrameHeight.chip
    }

    private func renderer(isSelected: Bool) -> ImageRenderer<some View> {
        let renderer = ImageRenderer(
            content: SegmentedPickerLabel(label: Text(verbatim: ""), isSelected: isSelected)
                .font(PulpeTypography.chipLabel)
                .foregroundStyle(Color.black)
        )
        renderer.scale = 2
        return renderer
    }

    private func size(isSelected: Bool) -> CGSize? {
        renderer(isSelected: isSelected).cgImage.map { CGSize(width: $0.width, height: $0.height) }
    }

    private func inkedPixels(isSelected: Bool) -> Int {
        guard let image = renderer(isSelected: isSelected).cgImage else { return -1 }
        var alpha = [UInt8](repeating: 0, count: image.width * image.height)
        let drawn: Void? = alpha.withUnsafeMutableBytes { buffer in
            CGContext(
                data: buffer.baseAddress,
                width: image.width,
                height: image.height,
                bitsPerComponent: 8,
                bytesPerRow: image.width,
                space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.alphaOnly.rawValue
            )?.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        }
        guard drawn != nil else { return -1 }
        return alpha.filter { $0 > 0 }.count
    }
}
