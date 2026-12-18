import SwiftUI

/// The three scenes of the « Séparé du budget » guide, in order.
enum SeparatedGuideStep: Int, CaseIterable {
    case separate, spend, share

    var next: SeparatedGuideStep? { Self(rawValue: rawValue + 1) }
}

/// Where the guide was opened from, sent with every guide event.
enum SeparatedGuideSource: String, Identifiable {
    /// The user turned « Compter dans mon budget du mois » off for the first time on this device.
    case auto
    /// « Comment ça marche ? ».
    case help

    var id: String { rawValue }
}

/// How one opening of the guide ended.
enum SeparatedGuideOutcome: Equatable {
    /// « Compris », the last scene's button.
    case completed
    /// Any other exit: « Passer », a swipe down, the sheet going away.
    case skipped

    var event: AnalyticsEvent {
        switch self {
        case .completed: .separatedAccountGuideCompleted
        case .skipped: .separatedAccountGuideSkipped
        }
    }
}

/// One opening of the guide: emits `viewed` when it opens and exactly one end event, whichever of the
/// final button and the view's disappearance reports first. Contract in `ANALYTICS_EVENTS`
/// (shared/src/feature-flags.ts): `source` only, never an amount or an account name.
@MainActor
struct SeparatedGuideSession {
    typealias Send = @MainActor (AnalyticsEvent, [String: Any]) -> Void

    let source: SeparatedGuideSource
    private let send: Send
    private var hasFinished = false

    init(
        source: SeparatedGuideSource,
        send: @escaping Send = { AnalyticsService.shared.capture($0, properties: $1) }
    ) {
        self.source = source
        self.send = send
    }

    func open() {
        send(.separatedAccountGuideViewed, ["source": source.rawValue])
    }

    /// Returns the outcome only for the first call of the opening.
    mutating func finish(_ outcome: SeparatedGuideOutcome) -> SeparatedGuideOutcome? {
        guard !hasFinished else { return nil }
        hasFinished = true
        send(outcome.event, ["source": source.rawValue])
        return outcome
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

/// Shared timing of the scenes: one flag flips on appear. Reduce Motion shows the end state at once.
struct SeparatedGuideTimeline: StepGuideTimeline {
    let isPlaying: Bool
    let reduceMotion: Bool

    /// The last element of each scene enters on this beat, by step.
    static let lastBeats: [Double] = [1, 6, 5]

    static func sceneDuration(step: Int) -> TimeInterval {
        StepGuideNavigation.sceneDuration(lastBeat: lastBeats[step])
    }

    var isSettled: Bool { isPlaying || reduceMotion }

    func animation(at beat: Double) -> SwiftUI.Animation {
        if reduceMotion { return .easeOut(duration: DesignTokens.Animation.fast) }
        return DesignTokens.Animation.entranceSpring.delay(beat * DesignTokens.Animation.quickSnap)
    }
}
