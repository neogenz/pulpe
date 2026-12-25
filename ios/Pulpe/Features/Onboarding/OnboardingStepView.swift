import SwiftUI

/// Base scaffold of every onboarding step, on the paper: an optional top (the month's hero from
/// the charges step on), the question and its precision, the step's form, and a pinned CTA.
/// The page scrolls as one, like the boards.
struct OnboardingStepView<Zone: View, Content: View>: View {
    let step: OnboardingStep
    let state: OnboardingState
    let canProceed: Bool
    var subtitle: String?
    /// The preview step writes its own title, with the first name.
    var showsCardTitle = true
    /// The registration step renders its own inline error.
    var showsGenericError = true
    var ctaTitle: String?
    let onNext: () -> Void
    @ViewBuilder let zone: () -> Zone
    @ViewBuilder let content: () -> Content

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var showContent = false
    @State private var canProceedTrigger = false
    @State private var isKeyboardUp = false
    @State private var viewportHeight: CGFloat = 0

    private var isEnabled: Bool {
        // `readyToComplete` / `isSubmitting` close the rapid-double-tap window on the preview CTA:
        // between "tap, nextStep() fires" and "onChange(readyToComplete) starts finishOnboarding",
        // the button stays tappable unless we block it here.
        canProceed && !state.isLoading && !state.readyToComplete && !state.isSubmitting
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxxl) {
                zone()

                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xl) {
                    if showsCardTitle {
                        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                            Text(step.title)
                                .font(PulpeTypography.entryTitle)
                                .titleLineHeight(DesignTokens.TitleLineHeight.question)
                                .foregroundStyle(Color.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                                .accessibilityAddTraits(.isHeader)
                            if let subtitle {
                                Text(subtitle)
                                    .font(PulpeTypography.onboardingSubtitle)
                                    .foregroundStyle(Color.textSecondary)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                        .padding(.horizontal, DesignTokens.Spacing.xs)
                    }

                    content()
                        .blurSlide(
                            showContent,
                            blur: DesignTokens.Animation.stepContentBlur,
                            rise: DesignTokens.Animation.stepContentRise
                        )

                    if showsGenericError, let error = state.error {
                        ErrorBanner(message: DomainErrorLocalizer.localize(error)) {
                            state.error = nil
                        }
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                    }
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.xl)
            .padding(.top, DesignTokens.Spacing.xxxl)
            .padding(.bottom, DesignTokens.Spacing.xl)
            .frame(maxWidth: DesignTokens.Entry.columnMaxWidth)
            // As tall as the visible page, so a tap anywhere on its empty area lands on the tap
            // catcher: the scroll view sits over the step's own one.
            .frame(maxWidth: .infinity, minHeight: viewportHeight, alignment: .top)
            .dismissKeyboardOnTap()
        }
        .onScrollGeometryChange(for: CGFloat.self) { geometry in
            geometry.containerSize.height - geometry.contentInsets.top - geometry.contentInsets.bottom
        } action: { _, height in
            viewportHeight = max(0, height)
        }
        .scrollBounceBehavior(.basedOnSize)
        .scrollDismissesKeyboard(.interactively)
        // The fade's height between the rows and the CTA: the keyboard scrolls the focused field
        // up to this edge, and without the gap the CTA cuts the field's bottom border.
        .safeAreaInset(edge: .bottom, spacing: DesignTokens.Spacing.lg) { cta }
        .background(Color.appBackground.ignoresSafeArea())
        .dismissKeyboardOnTap()
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in
            setKeyboardUp(true)
        }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in
            setKeyboardUp(false)
        }
        .onChange(of: canProceed) { oldValue, newValue in
            // Celebration haptic only on the false→true flip (CTA just unlocked)
            if !oldValue && newValue { canProceedTrigger.toggle() }
        }
        .task {
            guard !showContent else { return }
            // No delay: the step already slides in, and its field must be usable as it lands.
            withAnimation(reduceMotion ? nil : DesignTokens.Animation.smoothEaseOut) { showContent = true }
        }
    }

    private func setKeyboardUp(_ isUp: Bool) {
        guard isUp != isKeyboardUp else { return }
        withAnimation(reduceMotion ? nil : DesignTokens.Animation.smoothEaseInOut) { isKeyboardUp = isUp }
    }

    private var cta: some View {
        Button {
            guard isEnabled else { return }
            onNext()
        } label: {
            if state.isLoading {
                ProgressView().accessibilityLabel("Chargement")
            } else {
                Text(ctaTitle ?? buttonTitle)
            }
        }
        // A request in flight keeps the solid fill: the CTA would flash pale then green again
        // before the step slides.
        .primaryButtonStyle(isEnabled: isEnabled || state.isLoading)
        .sensoryFeedback(.success, trigger: canProceedTrigger)
        .accessibilityValue(isEnabled ? "" : "désactivé")
        .padding(.horizontal, DesignTokens.Spacing.xl)
        .frame(maxWidth: DesignTokens.Entry.columnMaxWidth)
        .frame(maxWidth: .infinity)
        .padding(.vertical, DesignTokens.Spacing.md)
        // The rows fade out above the CTA instead of being sliced by its edge, so the card
        // reads as going on under it.
        // Down under the keyboard too: it is see-through, and the rows scrolled under the CTA
        // would show through it.
        .background(Color.appBackground.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) {
            LinearGradient(
                colors: [Color.appBackground.opacity(0), Color.appBackground],
                startPoint: .top,
                endPoint: .bottom
            )
                .frame(height: DesignTokens.Spacing.lg)
                .offset(y: -DesignTokens.Spacing.lg)
                // The keyboard scrolls the focused field just above the CTA: the fade would wash
                // out its bottom edge.
                .opacity(isKeyboardUp ? 0 : 1)
                .allowsHitTesting(false)
        }
    }

    private var buttonTitle: String {
        switch step {
        case .registration: AppLocale.string("Créer mon compte")
        case .budgetPreview: budgetPreviewButtonTitle
        case .welcome: AppLocale.string("Commencer")
        default: AppLocale.string("Continuer")
        }
    }

    /// The user has just spent 5+ steps configuring their budget: "Créer mon budget" would read as if
    /// they hadn't done the work. The title confirms what actually happened, by health state.
    private var budgetPreviewButtonTitle: String {
        switch state.emotionState {
        case .comfortable: AppLocale.string("C'est parti")
        case .tight: AppLocale.string("Valider mon budget")
        case .deficit: AppLocale.string("Valider et affiner")
        }
    }
}

extension OnboardingStepView where Zone == EmptyView {
    init(
        step: OnboardingStep,
        state: OnboardingState,
        canProceed: Bool,
        subtitle: String? = nil,
        onNext: @escaping () -> Void,
        @ViewBuilder content: @escaping () -> Content
    ) {
        self.init(
            step: step, state: state, canProceed: canProceed, subtitle: subtitle,
            onNext: onNext, zone: { EmptyView() }, content: content
        )
    }
}

// MARK: - Currency Swap Sheet

struct OnboardingCurrencySwapSheet: View {
    @Bindable var state: OnboardingState
    @Environment(\.dismiss) private var dismiss
    @State private var draft: SupportedCurrency

    init(state: OnboardingState) {
        self._state = Bindable(state)
        self._draft = State(initialValue: state.currency)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
            Text("Choisis ta devise")
                .font(PulpeTypography.title3)

            Text(
                """
                On l'utilisera pour afficher tous tes montants. \
                Tu peux la changer à tout moment dans tes paramètres.
                """
            )
            .font(PulpeTypography.body)
            .foregroundStyle(Color.onSurfaceVariant)
            .fixedSize(horizontal: false, vertical: true)

            SegmentedPicker(selection: $draft, title: nil) { currency in
                Text("\(currency.flag) \(currency.rawValue)")
            }

            Button {
                state.selectCurrency(draft)
                dismiss()
            } label: {
                Text("Utiliser \(draft.nativeName)")
            }
            .primaryButtonStyle(isEnabled: true)
        }
        .padding(DesignTokens.Spacing.xxl)
        .intrinsicSheetPresentation()
    }
}
