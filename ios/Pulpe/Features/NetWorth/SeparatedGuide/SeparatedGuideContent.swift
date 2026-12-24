import Foundation

/// The three scenes of the « Séparé du budget » guide, in order.
enum SeparatedGuideStep: Int, CaseIterable {
    case separate, spend, share

    var next: SeparatedGuideStep? { Self(rawValue: rawValue + 1) }
}

/// Alias for the views the iOS redesign branch owns; to inline once it has merged.
typealias SeparatedGuideSource = StepGuideSource

/// How one opening of the guide ended.
enum SeparatedGuideOutcome: StepGuideOutcome {
    /// « Compris », the last scene's button.
    case completed
    /// Any other exit: « Passer », a swipe down, the sheet going away.
    case skipped

    static let viewedEvent = AnalyticsEvent.separatedAccountGuideViewed

    var event: AnalyticsEvent {
        switch self {
        case .completed: .separatedAccountGuideCompleted
        case .skipped: .separatedAccountGuideSkipped
        }
    }
}

/// The example figures the three scenes tell one story with. The figures after the rent and the share
/// are computed, so the scenes can never show numbers that contradict each other.
enum SeparatedGuideSample {
    static let available: Decimal = 4000
    static let account: Decimal = 3000
    static let rent: Decimal = 2000
    static let share: Decimal = 1000

    static var accountAfterRent: Decimal { account - rent }
    static var availableAfterShare: Decimal { available - share }
    static var accountAfterShare: Decimal { accountAfterRent + share }
}

/// First-open gate of the guide. The decision lives outside SwiftUI so "once, by a manual move" is
/// unit-tested; the key is per device and written when the guide opens, whichever way it opened.
enum SeparatedGuideGate {
    static let storageKey = "hasSeenSeparatedGuide"

    /// `isCounted` is the value the user just set: only a move to off opens the guide, never a starting value.
    static func opensByItself(hasSeen: Bool, isCounted: Bool) -> Bool { !hasSeen && !isCounted }
}

struct SeparatedGuideTimeline: StepGuideTimeline {
    let isPlaying: Bool
    let reduceMotion: Bool

    static let lastBeats: [Double] = [1, 6, 5]
}
