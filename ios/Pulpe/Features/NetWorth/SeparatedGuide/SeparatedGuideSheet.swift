import SwiftUI

/// The « Séparé du budget » guide: three pages, each an animated example above a title and one sentence,
/// presented over the account form. It never saves anything; the form stays as it was.
///
/// `onClose` fires once per opening, whichever way it ends.
struct SeparatedGuideSheet: View {
    let currency: SupportedCurrency
    let onClose: () -> Void

    @State private var stepIndex = 0
    @State private var session: StepGuideSession<SeparatedGuideOutcome>

    init(
        source: StepGuideSource,
        currency: SupportedCurrency,
        onClose: @escaping () -> Void
    ) {
        self.currency = currency
        self.onClose = onClose
        _session = State(initialValue: StepGuideSession(source: source))
    }

    var body: some View {
        NavigationStack {
            StepGuide(
                step: $stepIndex,
                count: SeparatedGuideStep.allCases.count,
                sceneDuration: SeparatedGuideTimeline.sceneDuration(step:),
                primaryIdentifier: "separatedGuidePrimary",
                primaryTitle: { Self.step($0).next == nil ? "Compris" : "Suivant" },
                exit: { _ in StepGuideExit(title: "Passer", identifier: "separatedGuideSkip") },
                title: { Text(Self.title(Self.step($0))) },
                message: { Text(message(Self.step($0))) },
                scene: { step, _ in SeparatedGuideScene(step: Self.step(step), currency: currency) },
                onComplete: { finish(.completed) },
                onExit: { finish(.skipped) }
            )
            .background(Color.sheetBackground)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Color.sheetBackground, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
        .standardSheetPresentation()
        .trackScreen("NetWorth_SeparatedGuide")
        .onAppear { session.open() }
        // A swipe down, or any dismissal the buttons did not cause, ends the guide as skipped.
        .onDisappear { finish(.skipped) }
    }

    private static func step(_ index: Int) -> SeparatedGuideStep { SeparatedGuideStep(rawValue: index) ?? .separate }

    private static func title(_ step: SeparatedGuideStep) -> LocalizedStringKey {
        switch step {
        case .separate: "De l'argent à suivre, pas à dépenser"
        case .spend: "Le loyer ne touche pas ton disponible"
        case .share: "Ta part sort de ton budget"
        }
    }

    private func message(_ step: SeparatedGuideStep) -> String {
        let sample = SeparatedGuideSample.self
        return switch step {
        case .separate:
            AppLocale.string("""
                Un compte commun, l'argent d'un chantier : je le suis ici, mais il ne compte pas dans ton disponible.
                """)
        case .spend:
            AppLocale.string("""
                Choisis le compte commun pour ton loyer de \(sample.rent.asAmount(for: currency)) : il baisse, \
                ton disponible ne bouge pas.
                """)
        case .share:
            AppLocale.string("""
                Ta part de \(sample.share.asAmount(for: currency)) est une dépense de ton budget, versée sur \
                le compte commun : ton disponible baisse une fois, le compte commun monte.
                """)
        }
    }

    private func finish(_ outcome: SeparatedGuideOutcome) {
        guard session.finish(outcome) else { return }
        onClose()
    }
}

#Preview {
    Color.clear.sheet(isPresented: .constant(true)) {
        SeparatedGuideSheet(source: .auto, currency: .chf) {}
    }
}
