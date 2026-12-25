import SwiftUI
import TipKit
import UIKit

/// A view on a screen of its own: a window of the size and safe area asked for, whichever
/// simulator runs the test, over the test host's own.
@MainActor
final class HostedScreen {
    private let window: UIWindow

    init(
        showing view: some View, size: CGSize, insets: UIEdgeInsets, sizeClass: UIUserInterfaceSizeClass = .compact
    ) throws {
        // On a simulator never used before a tip opens over the page, and no longer once seen.
        Tips.hideAllTipsForTesting()
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else {
            throw URLError(.resourceUnavailable)
        }
        window = UIWindow(windowScene: scene)
        window.frame = CGRect(origin: .zero, size: size)
        // The simulator's own insets are read first: a view laid out under them, then under the
        // ones asked for, keeps some of the first (the status bar blur).
        window.rootViewController = UIViewController()
        window.isHidden = false
        window.layoutIfNeeded()
        let own = window.safeAreaInsets

        let host = UIHostingController(rootView: view)
        host.traitOverrides.horizontalSizeClass = sizeClass
        host.overrideUserInterfaceStyle = .light
        host.additionalSafeAreaInsets = UIEdgeInsets(
            top: insets.top - own.top, left: insets.left - own.left,
            bottom: insets.bottom - own.bottom, right: insets.right - own.right
        )
        window.rootViewController = host
        window.layoutIfNeeded()
    }

    func close() {
        window.endEditing(true)
        window.isHidden = true
    }

    /// Raises a keyboard that no view of the screen asked for, as a sheet's field does.
    func openForeignKeyboard(height: CGFloat) {
        let field = UITextField()
        field.inputView = UIView(frame: CGRect(x: 0, y: 0, width: 0, height: height))
        window.addSubview(field)
        window.makeKey()
        field.becomeFirstResponder()
    }

    /// What scrolls on the screen, except a field, which scrolls its own text.
    var scrollViews: [UIScrollView] {
        func scrollViews(in view: UIView) -> [UIScrollView] {
            guard !(view is UITextField) else { return [] }
            return ((view as? UIScrollView).map { [$0] } ?? []) + view.subviews.flatMap(scrollViews)
        }
        return scrollViews(in: window)
    }

    /// The width the pages take: over the window's own, their sides are cut.
    var widestPage: CGFloat {
        scrollViews.map { page in
            let scrollsSideways = page.contentSize.height <= page.bounds.height
            return scrollsSideways ? page.frame.width : max(page.frame.width, page.contentSize.width)
        }.max() ?? 0
    }

    /// Runs what the first list on screen does when it is pulled down.
    func pullToRefresh() throws {
        func control(in view: UIView) -> UIRefreshControl? {
            (view as? UIScrollView)?.refreshControl ?? view.subviews.lazy.compactMap(control).first
        }
        guard let control = control(in: window) else { throw URLError(.resourceUnavailable) }
        control.sendActions(for: .valueChanged)
    }

    /// The screen once nothing moves on it: past a skeleton's shortest stay and the fade that follows,
    /// two shots in a row alike. On a busy machine the first screens are still being drawn by then.
    /// A page that never leaves its skeleton has no stay or fade to wait for.
    func settledPixels(paperRow: Int? = nil, staysLoading: Bool = false) async throws -> ScreenPixels {
        if !staysLoading { try await Task.sleep(for: .milliseconds(1_200)) }
        var last = try pixels(paperRow: paperRow)
        for _ in 0..<20 {
            try await Task.sleep(for: .milliseconds(200))
            let next = try pixels(paperRow: paperRow)
            if next == last { return next }
            last = next
        }
        throw URLError(.timedOut)
    }

    /// `paperRow`: a row whose left margin is bare, halfway down unless told otherwise.
    func pixels(paperRow: Int? = nil) throws -> ScreenPixels {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let image = UIGraphicsImageRenderer(bounds: window.bounds, format: format).image { _ in
            window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
        }
        guard let source = image.cgImage, let pixels = ScreenPixels(of: source, paperRow: paperRow) else {
            throw URLError(.cannotDecodeContentData)
        }
        return pixels
    }
}

/// A screen's pixels, one per point.
struct ScreenPixels: Equatable {
    let width: Int
    let height: Int
    private let bytes: [UInt8]
    private let paper: [Int]

    init?(of source: CGImage, paperRow: Int? = nil) {
        width = source.width
        height = source.height
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        guard let context = CGContext(
            data: &pixels, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return nil }
        context.draw(source, in: CGRect(x: 0, y: 0, width: width, height: height))
        bytes = pixels
        let margin = ((paperRow ?? source.height / 2) * source.width + 2) * 4
        paper = pixels[margin..<margin + 3].map(Int.init)
    }

    func color(x: Int, y: Int) -> [Int] { (0..<3).map { Int(bytes[(y * width + x) * 4 + $0]) } }

    func isPaper(x: Int, y: Int) -> Bool {
        zip(color(x: x, y: y), paper).allSatisfy { abs($0 - $1) <= 3 }
    }

    /// The top edge of the first block at least this tall, read down one column: a shadow or a
    /// tint may precede it, the edge itself is the sharpest step.
    func firstBlock(below top: Int, x: Int, rows: Int) -> Int? {
        guard top < height - 1 else { return nil }
        var start: Int?
        for y in top..<height - 1 {
            // One row of paper colour is the soft edge of a placeholder on its white card.
            guard !isPaper(x: x, y: y) || !isPaper(x: x, y: y + 1) else { start = nil; continue }
            let first = start ?? y
            start = first
            guard y - first + 1 == rows else { continue }
            return (first..<first + 12).max { step(x: x, y: $0) < step(x: x, y: $1) }
        }
        return nil
    }

    private func step(x: Int, y: Int) -> Int {
        zip(color(x: x, y: y), color(x: x, y: y - 1)).map { abs($0 - $1) }.reduce(0, +)
    }

    /// The bands of rows where something is drawn in these columns, a line of text or its placeholder.
    func bands(columns: Range<Int>, from top: Int) -> [ClosedRange<Int>] {
        let drawn = (top..<height).filter { y in columns.contains { !isPaper(x: $0, y: y) } }
        return drawn.reduce(into: []) { bands, y in
            if let last = bands.last, last.upperBound == y - 1 {
                bands[bands.count - 1] = last.lowerBound...y
            } else {
                bands.append(y...y)
            }
        }
    }

    /// The first band of rows holding dark text.
    func firstInk(columns: Range<Int>) -> ClosedRange<Int>? {
        let isInked = { hasInk(columns: columns, rows: $0..<$0 + 1) }
        guard let top = (0..<height).first(where: isInked) else { return nil }
        let end = (top..<height).first { !isInked($0) } ?? height
        return top...(end - 1)
    }

    /// Dark text, which a placeholder never is.
    func hasInk(columns: Range<Int>, rows: Range<Int>) -> Bool {
        rows.contains { y in columns.contains { color(x: $0, y: y).allSatisfy { $0 < 90 } } }
    }
}
