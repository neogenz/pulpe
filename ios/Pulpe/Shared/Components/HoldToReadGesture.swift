import SwiftUI
import UIKit

/// A short hold, after which the finger reads what it passes over. The page keeps every vertical
/// pull, even one that rests first; a finger gone sideways reads until it lifts, however it drifts.
///
/// Bridged from UIKit for the reason `HorizontalPanGesture` gives. Swift Charts' own
/// `chartXSelection` is no way out: it blocks a slow scroll, and one that rests before it moves.
struct HoldToReadGesture: UIGestureRecognizerRepresentable {
    let minimumDuration: TimeInterval
    /// Where the finger is, in the view's own space.
    let onRead: (CGPoint) -> Void
    /// The finger lifted, or the page or the system took the touch.
    let onEnd: () -> Void

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator {
        Coordinator()
    }

    func makeUIGestureRecognizer(context: Context) -> UILongPressGestureRecognizer {
        let recognizer = UILongPressGestureRecognizer()
        recognizer.minimumPressDuration = minimumDuration
        recognizer.delegate = context.coordinator
        return recognizer
    }

    func handleUIGestureRecognizerAction(_ recognizer: UILongPressGestureRecognizer, context: Context) {
        if context.coordinator.followFinger(of: recognizer) {
            onRead(context.converter.localLocation)
        } else {
            onEnd()
        }
    }

    /// Decides who follows the finger, the reading or the page.
    @MainActor
    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        private weak var pagePan: UIPanGestureRecognizer?
        private var holdX: CGFloat = 0

        /// `false` once the reading is over: finger lifted, touch cancelled, or page scrolling.
        /// A finger gone sideways is taken from the page here.
        func followFinger(of hold: UILongPressGestureRecognizer) -> Bool {
            guard hold.state == .began || hold.state == .changed else { return false }
            if pagePan?.state == .began || pagePan?.state == .changed { return false }
            let fingerX = hold.location(in: nil).x
            if hold.state == .began { holdX = fingerX }
            if abs(fingerX - holdX) > hold.allowableMovement {
                // Turned off and on again, a recognizer drops the touch it follows.
                pagePan?.isEnabled = false
                pagePan?.isEnabled = true
                pagePan = nil
            }
            return true
        }

        func gestureRecognizer(
            _ gestureRecognizer: UIGestureRecognizer,
            shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
        ) -> Bool {
            guard let pan = (other.view as? UIScrollView)?.panGestureRecognizer, pan === other else { return false }
            pagePan = pan
            return true
        }
    }
}
