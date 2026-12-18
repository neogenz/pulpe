import CoreGraphics
@testable import Pulpe
import SwiftUI
import Testing

@Suite("SegmentedPickerLabel")
@MainActor
struct SegmentedPickerLabelTests {
    @Test func check_onEachOption_drawnOnTheChosenOneOnly() {
        // An empty label leaves only the check to draw.
        #expect(inkedPixels(isSelected: true) > 0)
        #expect(inkedPixels(isSelected: false) == 0)
    }

    @Test func checkPlace_onEachOption_keptSoTheLabelDoesNotMove() {
        #expect(size(isSelected: true) == size(isSelected: false))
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
