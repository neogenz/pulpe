import SwiftUI

struct WelcomeStep: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var showLogin = false
    @State private var isAppeared = false
    @Bindable var state: OnboardingState

    /// Computed, not `static let`: a stored constant would freeze the language the app
    /// happened to be in when the type was first touched.
    private static var consentMarkdown: AttributedString {
        AppURLs.legalDisclosure(for: .welcome)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xl) {
                header
                illustration
                    // The stickers sit at fixed offsets around the ring: bigger text piles them on one another.
                    .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                    .frame(maxWidth: .infinity)
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                    Text("Ton mois, prévu d'avance.")
                        .font(PulpeTypography.welcomeTitle)
                        .titleLineHeight(DesignTokens.TitleLineHeight.display)
                        .tracking(DesignTokens.Tracking.statusPage)
                        .foregroundStyle(Color.heroInk)
                        .accessibilityAddTraits(.isHeader)
                    Text("Ton budget est prêt en 2 minutes.")
                        .font(PulpeTypography.onboardingSubtitle)
                        .foregroundStyle(Color.heroInkSecondary)
                }
                .opacity(isAppeared ? 1 : 0)
                .offset(y: isAppeared ? 0 : 20)
                .animation(reduceMotion ? nil : DesignTokens.Animation.entranceSpring.delay(0.15), value: isAppeared)

                actions
                    .opacity(isAppeared ? 1 : 0)
                    .offset(y: isAppeared ? 0 : 10)
                    .animation(reduceMotion ? nil : DesignTokens.Animation.entranceSpring.delay(0.3), value: isAppeared)
            }
            .padding(.horizontal, DesignTokens.Spacing.xxl)
            .padding(.vertical, DesignTokens.Spacing.lg)
            .frame(maxWidth: DesignTokens.Entry.columnMaxWidth)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .environment(\.colorScheme, .dark)
        // After the forced dark mode, which is for the inks only: the forest follows the phone's.
        .background { EntryZoneBackground() }
        .trackScreen("Onboarding_Welcome")
        .task {
            // Idempotency guard lives on `OnboardingState`, not on this view: the
            // parent `OnboardingFlow` tears down and recreates `WelcomeStep` on any
            // back-nav via `.id(state.currentStep)`. A local `@State` guard would
            // reset between firstName → Retour → Welcome and re-fire the funnel event.
            guard !state.hasEmittedWelcomeViewed else { return }
            state.hasEmittedWelcomeViewed = true
            AnalyticsService.shared.capture(.welcomeViewed)
        }
        .sheet(isPresented: $showLogin) {
            LoginView(isPresented: $showLogin)
        }
        .task {
            if reduceMotion {
                isAppeared = true
            } else {
                withAnimation(DesignTokens.Animation.entranceSpring.delay(0.1)) {
                    isAppeared = true
                }
            }
        }
    }

    private var header: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            PulpeIcon(size: DesignTokens.IconSize.compact)
            Text("pulpe")
                .font(PulpeTypography.sectionTitle)
                .foregroundStyle(Color.heroInk)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Pulpe")
    }

    /// Decorative: a sample month as the ring, with three stickers around it (V2 welcome): a
    /// planned charge, a spending already ticked off, and the promise that amounts are encrypted.
    /// They sit around the ring, never over the figure in its middle.
    private var illustration: some View {
        let month = Formatters.monthNameInText(for: Calendar.current.component(.month, from: .now))
        // The ring's figures add up: 6'200 in, 3'021.50 charges, 588 saved, 2'590.50 left.
        let income: Decimal = 6200, charges: Decimal = 3021.5, savings: Decimal = 588
        let rent: Decimal = 1850, groceries: Decimal = 84.3
        return OnboardingBudgetRing(
            income: income, charges: charges, savings: savings, currency: .chf,
            subtitle: "\(SupportedCurrency.chf.rawValue) · \(month)"
        )
            .padding(.top, DesignTokens.Spacing.lg)
            .padding(.bottom, DesignTokens.Spacing.xxxl)
            .frame(maxWidth: .infinity)
            .overlay(alignment: .topLeading) {
                OnboardingSticker(
                    icon: .tinted("house", tint: .financialExpense, wash: .overWash),
                    content: .figure(label: AppLocale.string("Loyer"), amount: rent.asAmount(for: .chf))
                )
                .rotationEffect(.degrees(DesignTokens.Entry.stickerTiltTopLeading))
            }
            .overlay(alignment: .bottomTrailing) {
                OnboardingSticker(
                    icon: .checked,
                    content: .entry(
                        title: "Migros", detail: AppLocale.string("pointé"),
                        amount: groceries.asAmount(for: .chf)
                    )
                )
                .rotationEffect(.degrees(DesignTokens.Entry.stickerTiltTrailing))
                .offset(y: -DesignTokens.Spacing.xl)
            }
            .overlay(alignment: .bottomLeading) {
                OnboardingSticker(
                    icon: .tinted("lock", tint: .financialSavings, wash: .accentWash),
                    content: .note(AppLocale.string("Montants chiffrés"))
                )
                .rotationEffect(.degrees(DesignTokens.Entry.stickerTiltBottomLeading))
            }
    }

    private var actions: some View {
        VStack(spacing: DesignTokens.Spacing.md) {
            // Social login: the primary path
            SocialLoginSection(
                onAuthenticated: { user, persistError in
                    state.applySocialSignup(user, persistError: persistError)
                },
                onForest: true
            )

            SocialLoginDivider(onForest: true)

            Button("S'inscrire avec email") { state.nextStep() }
                .buttonStyle(ForestTintButtonStyle())

            Button("J'ai déjà un compte") { showLogin = true }
                .font(PulpeTypography.buttonPrimary)
                .foregroundStyle(Color.heroAccentPositive)
                .textLinkButtonStyle()
                .frame(minHeight: DesignTokens.TapTarget.minimum)
                .contentShape(Rectangle())
                .accessibilityIdentifier("existingAccountButton")

            // Implicit consent covers all auth methods
            OnboardingConsentText(attributed: Self.consentMarkdown, onForest: true)
        }
    }
}

/// Floating white card of the welcome illustration (V2 `.oz-stk`): an icon and a short text.
/// Light tokens inside, though the forest around it runs in dark mode.
private struct OnboardingSticker: View {
    enum Icon {
        case tinted(String, tint: Color, wash: Color)
        /// The green disc with a tick that marks a spending as « pointé ».
        case checked
    }

    enum Content {
        /// A small label over an amount (« Loyer » / 1'850).
        case figure(label: String, amount: String)
        /// A name over its state, the amount on the right (« Migros » / « pointé » · 84.30).
        case entry(title: String, detail: String, amount: String)
        /// One line of text (« Montants chiffrés »).
        case note(String)
    }

    let icon: Icon
    let content: Content

    var body: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            iconView
            switch content {
            case let .figure(label, amount):
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
                    detailText(label)
                    amountText(amount)
                }
            case let .entry(title, detail, amount):
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
                    titleText(title)
                    detailText(detail)
                }
                amountText(amount)
            case let .note(title):
                titleText(title)
            }
        }
        .padding(.leading, DesignTokens.Spacing.sm)
        .padding(.trailing, DesignTokens.Spacing.md)
        .padding(.vertical, DesignTokens.Spacing.sm)
        .background(Color.surface, in: Capsule())
        .shadow(DesignTokens.Shadow.elevated)
        .environment(\.colorScheme, .light)
    }

    @ViewBuilder
    private var iconView: some View {
        switch icon {
        case let .tinted(systemImage, tint, wash):
            Image(systemName: systemImage)
                .font(PulpeTypography.caption2.weight(.bold))
                .foregroundStyle(tint)
                .frame(width: DesignTokens.Entry.stepBadge, height: DesignTokens.Entry.stepBadge)
                .background(wash, in: Circle())
        case .checked:
            Image(systemName: "checkmark")
                .font(PulpeTypography.caption2.weight(.heavy))
                .foregroundStyle(Color.textOnPrimary)
                .frame(width: DesignTokens.Entry.stepBadge, height: DesignTokens.Entry.stepBadge)
                .background(Color.pulpePrimary, in: Circle())
        }
    }

    private func titleText(_ text: String) -> some View {
        Text(text)
            .font(PulpeTypography.labelLarge)
            .foregroundStyle(Color.textPrimary)
    }

    private func detailText(_ text: String) -> some View {
        Text(text)
            .font(PulpeTypography.stickerDetail)
            .foregroundStyle(Color.textSecondary)
    }

    private func amountText(_ amount: String) -> some View {
        Text(verbatim: amount)
            .font(PulpeTypography.stickerAmount)
            .foregroundStyle(Color.textPrimary)
            .monospacedDigit()
    }
}

/// Translucent white capsule on the forest (V2 `btn.tint`).
private struct ForestTintButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        CapsuleButtonBody(configuration: configuration, size: .regular, fill: Color.heroTile, foreground: Color.heroInk)
    }
}

#Preview {
    WelcomeStep(state: OnboardingState())
        .environment(AppState())
}
