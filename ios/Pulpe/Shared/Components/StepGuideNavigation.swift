import CoreGraphics
import Foundation

/// Pure rules of a `StepGuide`: which step a button or a swipe leads to, and what is shown on it.
/// `step` is zero-based.
enum StepGuideNavigation {
    /// Horizontal pull, in points, below which a pan is a wobble and not a page turn.
    static let swipeThreshold: CGFloat = 60

    static func next(from step: Int, count: Int) -> Int? {
        step + 1 < count ? step + 1 : nil
    }

    static func previous(from step: Int) -> Int? {
        step > 0 ? step - 1 : nil
    }

    /// A pull to the left turns to the next step, a pull to the right to the previous one;
    /// nothing before the first step or after the last.
    static func swipeTarget(from step: Int, count: Int, translation: CGFloat) -> Int? {
        if translation <= -swipeThreshold { return next(from: step, count: count) }
        if translation >= swipeThreshold { return previous(from: step) }
        return nil
    }

    static func showsBack(step: Int) -> Bool { step > 0 }

    /// Only once the scene has finished, and never under Reduce Motion, where the scene is already at its end.
    static func showsReplay(sceneHasFinished: Bool, reduceMotion: Bool) -> Bool {
        sceneHasFinished && !reduceMotion
    }

    /// How long a scene plays when its last element enters on `lastBeat`, the spring included.
    static func sceneDuration(lastBeat: Double) -> TimeInterval {
        lastBeat * DesignTokens.Animation.quickSnap + settleTime
    }

    private static let settleTime: TimeInterval = 0.8
}
