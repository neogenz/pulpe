import SwiftUI

/// The guide of « Comparer avec mes comptes »: three pages, each an animated example above a
/// title and one sentence. A page of the comparison sheet, not a sheet of its own: the parent
/// owns the navigation bar and swaps this view in and out.
///
/// `onFinish` fires once per opening with how it ended; the parent shows the form.
struct ReconcileGuideView: View {
    let source: ReconcileGuideSource
    let currency: SupportedCurrency
    let onFinish: (ReconcileGuideOutcome) -> Void

    @State private var stepIndex = 0
    @State private var session: ReconcileGuideSession

    init(
        source: ReconcileGuideSource,
        currency: SupportedCurrency,
        session: ReconcileGuideSession? = nil,
        onFinish: @escaping (ReconcileGuideOutcome) -> Void
    ) {
        self.source = source
        self.currency = currency
        self.onFinish = onFinish
        _session = State(initialValue: session ?? ReconcileGuideSession(source: source))
    }

    var body: some View {
        StepGuide(
            step: $stepIndex,
            count: ReconcileGuideStep.allCases.count,
            sceneDuration: ReconcileGuideTimeline.sceneDuration(step:),
            spacing: { ReconcileGuideScene.isCompact($0) ? DesignTokens.Spacing.xl : DesignTokens.Spacing.xxl },
            primaryIdentifier: "reconcileGuidePrimary",
            primaryTitle: { Self.step($0).next == nil ? "Comparer maintenant" : "Suivant" },
            exit: { _ in StepGuideExit(title: "Passer", identifier: "reconcileGuideSkip") },
            title: { Text(LocalizedStringKey(ReconcileGuideCopy.title(Self.step($0)))) },
            message: { Text(LocalizedStringKey(ReconcileGuideCopy.message(Self.step($0)))) },
            scene: { ReconcileGuideScene(step: Self.step($0), currency: currency, pageHeight: $1) },
            onComplete: { finish(.completed) },
            onExit: { finish(.skipped) }
        )
        .background(Color.sheetBackground)
        .toolbar {
            // Same corners as the form that follows: close left, one action right
            // From the replay, close returns to the form like « Passer »; from the first opening it closes the sheet
            ToolbarItem(placement: .cancellationAction) {
                SheetCloseButton(action: source == .help ? { finish(.skipped) } : nil)
            }
        }
        // Opaque, so a scrolled page stays under « Passer » and the close button, never behind them.
        .toolbarBackground(Color.sheetBackground, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .trackScreen("Reconcile_Guide")
        .onAppear { session.open() }
        // A swipe down, or any dismissal the buttons did not cause, ends the guide as skipped.
        .onDisappear { finish(.skipped) }
    }

    private static func step(_ index: Int) -> ReconcileGuideStep { ReconcileGuideStep(rawValue: index) ?? .same }

    private func finish(_ outcome: ReconcileGuideOutcome) {
        guard let outcome = session.finish(outcome) else { return }
        onFinish(outcome)
    }
}

/// The animated example above each page of the guide. It only shows and animates
/// `ReconcileGuideSample`. Each page is its own view, so turning a page starts its animation
/// from scratch. VoiceOver reads the caption instead of the drawing.
struct ReconcileGuideScene: View {
    let step: ReconcileGuideStep
    let currency: SupportedCurrency
    /// 0 until measured.
    var pageHeight: CGFloat = 0

    var body: some View {
        ReconcileGuideExample(step: step, currency: currency)
        .padding(DesignTokens.Spacing.lg)
        .frame(maxWidth: .infinity, minHeight: minHeight, alignment: .center)
        .background(Color.sunk, in: RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.surface))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(ReconcileGuideCopy.caption(step, currency: currency))
    }

    /// A page as short as an iPhone SE's: the example and the space around it tighten so the sentence under
    /// it shows without scrolling.
    static func isCompact(_ pageHeight: CGFloat) -> Bool {
        pageHeight > 0 && pageHeight < Layout.compactPageHeight
    }

    /// On an iPhone SE the full height would push the page's sentence out of sight.
    private var minHeight: CGFloat {
        pageHeight > 0 ? min(Layout.minHeight, pageHeight * Layout.maxPageShare) : Layout.minHeight
    }

    private enum Layout {
        /// Keeps the title from jumping when a page is shorter than the others.
        static let minHeight: CGFloat = 340
        /// The example never takes more than this share of the page: on an iPhone SE, as tall as the typing
        /// example once tightened, and still short enough for the first scene's two-line title and sentence.
        static let maxPageShare: CGFloat = 0.64
        /// Between an iPhone SE's page (about 430 pt) and an iPhone 17's (about 580 pt).
        static let compactPageHeight: CGFloat = 500
    }
}

// MARK: - Timeline

/// Shared timing of the pages: one flag flips on appear, every element animates to its end
/// state on its own beat. Reduce Motion shows the end state at once.
struct ReconcileGuideTimeline: StepGuideTimeline {
    let isPlaying: Bool
    let reduceMotion: Bool

    /// The last element of each scene enters on this beat, by step.
    static let lastBeats: [Double] = [3, 9, 8]

    static func sceneDuration(step: Int) -> TimeInterval {
        StepGuideNavigation.sceneDuration(lastBeat: lastBeats[step])
    }

    /// `true` once the element should show its end state.
    var isSettled: Bool { isPlaying || reduceMotion }

    func animation(at beat: Double) -> SwiftUI.Animation {
        if reduceMotion { return .easeOut(duration: DesignTokens.Animation.fast) }
        return DesignTokens.Animation.entranceSpring.delay(beat * DesignTokens.Animation.quickSnap)
    }
}

#Preview {
    NavigationStack {
        ReconcileGuideView(source: .auto, currency: .chf) { _ in }
    }
}
