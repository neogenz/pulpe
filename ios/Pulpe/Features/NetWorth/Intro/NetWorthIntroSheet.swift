import SwiftUI

/// « Mon patrimoine » explainer: three pages, each an animated example card above a title and
/// a short text. Opens by itself on the first visit, then from the « ? » of the page.
///
/// `onFinish` fires once per opening with how it ended; the parent dismisses the sheet.
struct NetWorthIntroSheet: View {
    let isEmpty: Bool
    let currency: SupportedCurrency
    let onFinish: (NetWorthIntroOutcome) -> Void

    @State private var stepIndex = 0
    @State private var session: StepGuideSession<NetWorthIntroOutcome>

    private var step: NetWorthIntroStep { Self.step(stepIndex) }
    private var action: NetWorthIntroAction { .primaryAction(step: step, isEmpty: isEmpty) }

    init(
        source: StepGuideSource,
        isEmpty: Bool,
        currency: SupportedCurrency,
        onFinish: @escaping (NetWorthIntroOutcome) -> Void
    ) {
        self.isEmpty = isEmpty
        self.currency = currency
        self.onFinish = onFinish
        _session = State(initialValue: StepGuideSession(source: source))
    }

    var body: some View {
        // In a navigation bar, « Plus tard » gets the system's place and margins, like every sheet's close button
        NavigationStack {
            content
                .background(Color.sheetBackground)
                // The last page has no « Plus tard »: the bar keeps its height so the card does not jump up
                .toolbar(.visible, for: .navigationBar)
        }
        .standardSheetPresentation()
        .trackScreen("NetWorth_Intro")
        .onAppear { session.open() }
        // A swipe down, or any dismissal the buttons did not cause, ends the intro as skipped.
        .onDisappear { finish(.skipped(step)) }
    }

    private var content: some View {
        StepGuide(
            step: $stepIndex,
            count: NetWorthIntroStep.allCases.count,
            sceneDuration: IntroTimeline.sceneDuration(step:),
            titleFont: PulpeTypography.onboardingTitle,
            primaryIdentifier: "netWorthIntroPrimary",
            primaryTitle: { _ in actionTitle },
            exit: { index in
                Self.step(index).next == nil ? nil
                    : StepGuideExit(title: "Plus tard", identifier: "netWorthIntroSkip", hint: "Ferme l'explication")
            },
            title: { Text(Self.title(Self.step($0))) },
            message: { Text(Self.message(Self.step($0), currency: currency)) },
            scene: { step, _ in NetWorthIntroScene(step: Self.step(step), currency: currency) },
            onComplete: { finish(.completed(action)) },
            onExit: { finish(.skipped(step)) }
        )
    }

    private static func step(_ index: Int) -> NetWorthIntroStep { NetWorthIntroStep(rawValue: index) ?? .overview }

    private static func title(_ step: NetWorthIntroStep) -> LocalizedStringKey {
        switch step {
        case .overview: "Tout ton argent, au même endroit"
        case .netWorth: "Ta situation en un coup d'œil"
        case .update: "Pointer déplace l'argent"
        }
    }

    static func message(_ step: NetWorthIntroStep, currency: SupportedCurrency) -> String {
        switch step {
        case .overview:
            AppLocale.string("""
                Comptes, épargne, placements, mais aussi ta voiture ou ton appart : ajoute tout ce que tu possèdes. \
                Ta banque affiche un autre montant ? Tape le nouveau.
                """)
        case .netWorth:
            AppLocale.string("""
                J'enlève ce que tu dois, crédit ou leasing. Il reste un chiffre : ta fortune nette, \
                l'état réel de tes finances.
                """)
        case .update:
            AppLocale.string("""
                Ton épargne de \(NetWorthIntroSample.savingsLine.asInlineCurrency(currency)) est prise sur ton compte \
                courant et versée sur ton compte épargne. Quand tu la pointes, Pulpe fait ce mouvement.
                """)
        }
    }

    private var actionTitle: LocalizedStringKey {
        switch action {
        case .next: "Suivant"
        case .done: "Compris"
        case .add: "Ajouter mon premier compte"
        }
    }

    private func finish(_ outcome: NetWorthIntroOutcome) {
        guard session.finish(outcome) else { return }
        onFinish(outcome)
    }
}

#Preview {
    Color.clear.sheet(isPresented: .constant(true)) {
        NetWorthIntroSheet(source: .auto, isEmpty: false, currency: .chf) { _ in }
    }
}
