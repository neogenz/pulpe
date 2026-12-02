import SwiftUI

/// The « Séparé du budget » guide: three pages, each an animated example above a title and one sentence,
/// presented over the account form. It never saves anything; the form stays as it was.
///
/// `onClose` fires once per opening, whichever way it ends.
struct SeparatedGuideSheet: View {
    let source: SeparatedGuideSource
    let currency: SupportedCurrency
    let onClose: () -> Void

    @State private var step: SeparatedGuideStep = .separate
    @State private var session: SeparatedGuideSession
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// « Suivant » hands VoiceOver to the new page's title, not back to the button.
    @AccessibilityFocusState private var isTitleFocused: Bool

    init(
        source: SeparatedGuideSource,
        currency: SupportedCurrency,
        session: SeparatedGuideSession? = nil,
        onClose: @escaping () -> Void
    ) {
        self.source = source
        self.currency = currency
        self.onClose = onClose
        _session = State(initialValue: session ?? SeparatedGuideSession(source: source))
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: DesignTokens.Spacing.lg) {
                ScrollView {
                    VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                        SeparatedGuideScene(step: step, currency: currency)
                        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                            Text(title)
                                .font(PulpeTypography.stepTitle)
                                .foregroundStyle(Color.textPrimary)
                                .accessibilityAddTraits(.isHeader)
                                .accessibilityFocused($isTitleFocused)
                            Text(message)
                                .font(PulpeTypography.bodyLarge)
                                .foregroundStyle(Color.textSecondary)
                        }
                        .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.top, DesignTokens.Spacing.lg)
                }
                .scrollBounceBehavior(.basedOnSize)
                // A new scene starts at its top
                .id(step)

                VStack(spacing: DesignTokens.Spacing.lg) {
                    StepDots(current: step.rawValue, total: SeparatedGuideStep.allCases.count)
                    Button(step.next == nil ? "Compris" : "Suivant") { primaryTapped() }
                        .primaryButtonStyle()
                        .accessibilityIdentifier("separatedGuidePrimary")
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.xl)
            .padding(.bottom, DesignTokens.Spacing.lg)
            .background(Color.sheetBackground)
            .animation(reduceMotion ? nil : DesignTokens.Animation.stepTransition, value: step)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Passer") { finish(.skipped) }
                        .accessibilityIdentifier("separatedGuideSkip")
                }
            }
            .toolbarBackground(Color.sheetBackground, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
        .standardSheetPresentation()
        .trackScreen("NetWorth_SeparatedGuide")
        .onAppear { session.open() }
        // A swipe down, or any dismissal the buttons did not cause, ends the guide as skipped.
        .onDisappear { finish(.skipped) }
    }

    private var title: LocalizedStringKey {
        switch step {
        case .separate: "De l'argent à suivre, pas à dépenser"
        case .spend: "Ses dépenses ne touchent que lui"
        case .share: "Ta part sort de ton budget"
        }
    }

    private var message: String {
        let sample = SeparatedGuideSample.self
        return switch step {
        case .separate:
            AppLocale.string("""
                Un compte commun, l'argent d'un chantier : je le suis ici, mais il ne compte pas dans ton disponible.
                """)
        case .spend:
            AppLocale.string("""
                Le loyer de \(sample.rent.asCompactAmount(for: currency)) part du compte commun : il baisse, \
                ton disponible ne bouge pas.
                """)
        case .share:
            AppLocale.string("""
                Ta part de \(sample.share.asCompactAmount(for: currency)) est une dépense de ton budget, versée sur \
                le compte commun : ton disponible baisse une fois, le compte commun monte.
                """)
        }
    }

    private func primaryTapped() {
        if let next = step.next {
            step = next
            isTitleFocused = true
        } else {
            finish(.completed)
        }
    }

    private func finish(_ outcome: SeparatedGuideOutcome) {
        guard session.finish(outcome) != nil else { return }
        onClose()
    }
}

#Preview {
    Color.clear.sheet(isPresented: .constant(true)) {
        SeparatedGuideSheet(source: .auto, currency: .chf) {}
    }
}
