import SwiftUI

/// The « Passer » / « Plus tard » of a guide step, shown in the navigation bar.
struct StepGuideExit {
    let title: LocalizedStringKey
    let identifier: String
    var hint: LocalizedStringKey?
}

/// Frame of the short animated guides: scene, title and sentence per step, then dots, « Retour » and the
/// primary button. A swipe turns the page, « Rejouer » restarts the scene once it has finished.
/// The scene is rebuilt on each step and each replay, so its animation starts from scratch.
///
/// The exit sits in the navigation bar, « Rejouer » just left of it, so it never covers the scene.
struct StepGuide<Scene: View>: View {
    @Binding var step: Int
    let count: Int
    /// How long the scene of a step plays, so « Rejouer » waits for its end and not for a longer scene's.
    let sceneDuration: (Int) -> TimeInterval
    var titleFont: Font = PulpeTypography.stepTitle
    /// Space between the scene and its text, given the measured page height (0 until measured).
    var spacing: (CGFloat) -> CGFloat = { _ in DesignTokens.Spacing.xxl }
    let primaryIdentifier: String
    let primaryTitle: (Int) -> LocalizedStringKey
    let exit: (Int) -> StepGuideExit?
    let title: (Int) -> Text
    let message: (Int) -> Text
    @ViewBuilder let scene: (Int, CGFloat) -> Scene
    let onComplete: () -> Void
    let onExit: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pageHeight: CGFloat = 0
    @State private var replayCount = 0
    @State private var sceneHasFinished = false
    @State private var pull: CGFloat = 0
    /// Moving hands VoiceOver to the new page's title, not back to a button that may be gone.
    @AccessibilityFocusState private var isTitleFocused: Bool

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            ScrollView {
                VStack(alignment: .leading, spacing: spacing(pageHeight)) {
                    scene(step, pageHeight)
                        // Past the first accessibility size the sample cards split words and cut amounts;
                        // the title and text below keep growing, and VoiceOver reads the scene's caption.
                        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
                        .id(replayCount)
                    VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                        title(step)
                            .font(titleFont)
                            .foregroundStyle(Color.textPrimary)
                            .accessibilityAddTraits(.isHeader)
                            .accessibilityFocused($isTitleFocused)
                        message(step)
                            .font(PulpeTypography.bodyLarge)
                            .foregroundStyle(Color.textSecondary)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
                .padding(.top, DesignTokens.Spacing.lg)
                .padding(.bottom, DesignTokens.Spacing.xs)
            }
            .scrollBounceBehavior(.basedOnSize)
            .onGeometryChange(for: CGFloat.self, of: \.size.height) { pageHeight = $0 }
            // A new step starts at its top
            .id(step)

            footer
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
        .padding(.bottom, DesignTokens.Spacing.lg)
        .animation(reduceMotion ? nil : DesignTokens.Animation.stepTransition, value: step)
        .gesture(
            HorizontalPanGesture(
                isEnabled: true,
                onChange: { pull = $0 },
                onEnd: { swiped(by: pull) },
                onCancel: { pull = 0 }
            )
        )
        .toolbar {
            if StepGuideNavigation.showsReplay(sceneHasFinished: sceneHasFinished, reduceMotion: reduceMotion) {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { replayCount += 1 } label: { Image(systemName: "arrow.counterclockwise") }
                        .accessibilityLabel("Rejouer l'animation")
                        .accessibilityIdentifier("stepGuideReplay")
                }
            }
            if let exit = exit(step) {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(exit.title, action: onExit)
                        .accessibilityIdentifier(exit.identifier)
                        .accessibilityHint(exit.hint ?? "")
                }
            }
        }
        .task(id: [step, replayCount]) {
            sceneHasFinished = false
            try? await Task.sleep(for: .seconds(sceneDuration(step)))
            if !Task.isCancelled { sceneHasFinished = true }
        }
    }

    private var footer: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            StepDots(current: step, total: count)
            Button(primaryTitle(step)) { primaryTapped() }
                .primaryButtonStyle()
                .accessibilityIdentifier(primaryIdentifier)
            // Always laid out, so the page does not change height when « Retour » appears on step 2
            let showsBack = StepGuideNavigation.showsBack(step: step)
            Button { move(to: StepGuideNavigation.previous(from: step)) } label: {
                Label("Retour", systemImage: "arrow.left")
            }
            .font(PulpeTypography.labelLarge)
            .foregroundStyle(Color.pulpePrimary)
            .padding(.vertical, DesignTokens.TapTarget.minimum / 2)
            .contentShape(Rectangle())
            .padding(.vertical, -DesignTokens.TapTarget.minimum / 2)
            .textLinkButtonStyle()
            .accessibilityIdentifier("stepGuideBack")
            .frame(maxWidth: .infinity, alignment: .leading)
            .opacity(showsBack ? 1 : 0)
            .disabled(!showsBack)
            .accessibilityHidden(!showsBack)
        }
    }

    private func primaryTapped() {
        if let next = StepGuideNavigation.next(from: step, count: count) {
            move(to: next)
        } else {
            onComplete()
        }
    }

    private func swiped(by translation: CGFloat) {
        pull = 0
        move(to: StepGuideNavigation.swipeTarget(from: step, count: count, translation: translation))
    }

    private func move(to target: Int?) {
        guard let target else { return }
        step = target
        isTitleFocused = true
    }
}

/// Where a guide was opened from, sent with every guide event: by itself, or from a help button.
enum StepGuideSource: String, Identifiable {
    case auto, help

    var id: String { rawValue }
}

/// How one opening of a guide ended, and the events that tell it.
/// Contract in `ANALYTICS_EVENTS` (shared/src/feature-flags.ts).
protocol StepGuideOutcome {
    static var viewedEvent: AnalyticsEvent { get }
    var event: AnalyticsEvent { get }
    /// What the end event carries besides `source`: never an amount or an account name.
    var details: [String: Any] { get }
}

extension StepGuideOutcome {
    var details: [String: Any] { [:] }
}

/// One opening of a guide: emits `viewed` when it opens and exactly one end event, whichever of the
/// final button and the view's disappearance reports first. `send` is the seam a test replaces.
@MainActor
struct StepGuideSession<Outcome: StepGuideOutcome> {
    let source: StepGuideSource
    var send: @MainActor (AnalyticsEvent, [String: Any]) -> Void = {
        AnalyticsService.shared.capture($0, properties: $1)
    }
    private(set) var hasFinished = false

    func open() {
        send(Outcome.viewedEvent, ["source": source.rawValue])
    }

    /// `true` only for the first call of the opening.
    mutating func finish(_ outcome: Outcome) -> Bool {
        guard !hasFinished else { return false }
        hasFinished = true
        send(outcome.event, outcome.details.merging(["source": source.rawValue]) { $1 })
        return true
    }
}

/// The timing a guide's scenes share: one flag flips on appear, then every element reaches its end
/// state on its own beat. Reduce Motion shows the end state at once.
protocol StepGuideTimeline {
    var isPlaying: Bool { get }
    var reduceMotion: Bool { get }
    /// The last element of each scene enters on this beat, by step.
    static var lastBeats: [Double] { get }

    /// `true` once an element should show its end state.
    var isSettled: Bool { get }
    func animation(at beat: Double) -> SwiftUI.Animation
}

extension StepGuideTimeline {
    static func sceneDuration(step: Int) -> TimeInterval {
        StepGuideNavigation.sceneDuration(lastBeat: lastBeats[step])
    }

    var isSettled: Bool { isPlaying || reduceMotion }

    func animation(at beat: Double) -> SwiftUI.Animation {
        if reduceMotion { return .easeOut(duration: DesignTokens.Animation.fast) }
        return DesignTokens.Animation.entranceSpring.delay(beat * DesignTokens.Animation.quickSnap)
    }
}

extension View {
    /// Fades in with `isShown` and lifts into place on its beat; under Reduce Motion it is already in place.
    func rise(_ timeline: some StepGuideTimeline, beat: Double, isShown: Bool) -> some View {
        opacity(isShown ? 1 : 0)
            .offset(y: timeline.isSettled ? 0 : DesignTokens.Spacing.sm)
            .animation(timeline.animation(at: beat), value: isShown)
    }
}
