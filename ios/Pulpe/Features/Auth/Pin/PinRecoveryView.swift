import OSLog
import SwiftUI

// MARK: - Recovery Step

enum RecoveryStep: Equatable {
    case enterRecoveryKey
    case createPin
    case confirmPin
    case processing
}

// MARK: - View

struct PinRecoveryView: View {
    let onComplete: () -> Void
    let onCancel: () -> Void
    let onSessionExpired: () -> Void

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var viewModel = PinRecoveryViewModel()
    @FocusState private var recoveryKeyFocus: Bool

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .pulpeBackground()
            .sensoryFeedback(.error, trigger: viewModel.hapticError)
            .sensoryFeedback(.success, trigger: viewModel.hapticSuccess)
            // Firmer than the soft key tap, and not the notification triad that
            // ends the flow — the code is noted, type it again.
            .sensoryFeedback(.impact(flexibility: .rigid), trigger: viewModel.hapticStepAdvance)
            .sheet(item: recoveryKeySheetItemBinding) { item in
                RecoveryKeySheet(recoveryKey: item.recoveryKey) {
                    onComplete()
                }
            }
            .alert("Clé de récupération", isPresented: $viewModel.showRecoveryKeyWarning) {
                Button("OK") { onComplete() }
            } message: {
                Text(AppLocale.string("""
                Ta récupération est réussie mais la nouvelle clé de récupération n'a pas pu être générée. \
                Tu peux en créer une depuis les réglages.
                """))
            }
            .onChange(of: viewModel.requiresReauthentication) { _, requiresReauthentication in
                guard requiresReauthentication else { return }
                onSessionExpired()
            }
    }

    // MARK: - Content

    @ViewBuilder
    private var content: some View {
        if viewModel.step == .enterRecoveryKey {
            recoveryKeyStep
        } else {
            PinFittingLayout(regularHeight: DesignTokens.Numpad.regularHeightWithoutLogout) { pinContent($0) }
        }
    }

    private func pinContent(_ density: PinDensity) -> some View {
        VStack(spacing: 0) {
            Spacer(minLength: density.gap(DesignTokens.Spacing.sm))

            switch viewModel.step {
            case .enterRecoveryKey:
                EmptyView()
            case .createPin:
                pinStep(
                    title: AppLocale.string("Nouveau code PIN"),
                    subtitle: AppLocale.string("\(PinConstants.length) chiffres"),
                    density: density
                )
            case .confirmPin:
                pinStep(title: AppLocale.string("Confirme ton code"), subtitle: nil, density: density)
            case .processing:
                processingStep
            }

            Spacer().frame(height: density.gap(DesignTokens.Spacing.lg))
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
    }

    // MARK: - Recovery Key Step

    private var recoveryKeyStep: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: DesignTokens.Spacing.xl) {
                        VStack(spacing: DesignTokens.Spacing.md) {
                            // The lifted field cut it in half under the back button.
                            if !recoveryKeyFocus {
                                Image(systemName: "key.horizontal")
                                    .font(PulpeTypography.title2)
                                    .foregroundStyle(Color.accentInk)
                                    .frame(width: DesignTokens.Entry.iconDisc, height: DesignTokens.Entry.iconDisc)
                                    .background(Color.accentWash, in: .circle)
                                    .accessibilityHidden(true)
                                    .transition(.opacity)
                            }
                            Text("Code oublié ?")
                                .font(PulpeTypography.onboardingTitle)
                                .tracking(DesignTokens.Tracking.pinTitle)
                                .foregroundStyle(Color.textPrimary)
                                .accessibilityAddTraits(.isHeader)
                            Text("""
                            Entre la clé de récupération notée quand tu as créé ton code. \
                            Tu choisiras ensuite un nouveau code, et tes montants seront rechiffrés avec.
                            """)
                                .font(PulpeTypography.stepSubtitle)
                                .foregroundStyle(Color.textSecondary)
                        }
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity)

                        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                            Text("Clé de récupération")
                                .font(PulpeTypography.inputLabel)
                                .foregroundStyle(Color.textSecondary)
                            recoveryKeyInput
                            if let error = viewModel.errorMessage {
                                Text(error)
                                    .font(PulpeTypography.footnote)
                                    .foregroundStyle(Color.errorPrimary)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .transition(.opacity)
                            }
                        }
                        .id(Self.recoveryKeyBlockID)

                        stepsCard
                    }
                    .padding(.horizontal, DesignTokens.Spacing.xl)
                    .padding(.top, DesignTokens.Spacing.md)
                }
                .scrollDismissesKeyboard(.interactively)
                .pulpeBackground()
                // Pinned: once the field scrolls above the keyboard, a back button inside the page
                // would slide under the clock, where a tap scrolls to the top instead of going back.
                .safeAreaInset(edge: .top, spacing: DesignTokens.Spacing.none) {
                    HStack {
                        Button(action: onCancel) {
                            Image(systemName: "chevron.left")
                                .font(PulpeTypography.headline)
                                .foregroundStyle(Color.textPrimary)
                                .frame(
                                    width: DesignTokens.TapTarget.minimum,
                                    height: DesignTokens.TapTarget.minimum
                                )
                                .background(Color.surfaceContainerLowest, in: .circle)
                                .shadow(DesignTokens.Shadow.card)
                        }
                        .plainPressedButtonStyle()
                        .accessibilityLabel("Retour")
                        Spacer()
                    }
                    .padding(.horizontal, DesignTokens.Spacing.xl)
                    .padding(.vertical, DesignTokens.Spacing.sm)
                    .background(Color.appBackground)
                }
                .safeAreaInset(edge: .bottom, spacing: DesignTokens.Spacing.lg) {
                    VStack(spacing: DesignTokens.Spacing.xs) {
                        continueButton
                        // At the largest text sizes, the link took the room of the field being typed into.
                        if !(recoveryKeyFocus && dynamicTypeSize.isAccessibilitySize) { contactSupportLink }
                    }
                    .padding(.horizontal, DesignTokens.Spacing.xl)
                    .padding(.bottom, DesignTokens.Spacing.xs)
                    .background(Color.appBackground)
                }
                .animation(DesignTokens.Animation.smoothEaseOut, value: viewModel.errorMessage)
                .animation(DesignTokens.Animation.smoothEaseOut, value: recoveryKeyFocus)
                // iOS only keeps the cursor line in view, so « Continuer » would cover the rest of
                // the field: lift the field and its error above the bar once the keyboard is up.
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                    liftKeyBlock(with: proxy)
                }
                .onChange(of: viewModel.errorMessage) { _, error in
                    if error != nil, recoveryKeyFocus { liftKeyBlock(with: proxy) }
                }
            }
            .toolbar(.hidden, for: .navigationBar)
            .task { recoveryKeyFocus = true }
        }
    }

    private static let recoveryKeyBlockID = "recoveryKeyBlock"

    private func liftKeyBlock(with proxy: ScrollViewProxy) {
        withAnimation(DesignTokens.Animation.smoothEaseOut) {
            proxy.scrollTo(Self.recoveryKeyBlockID, anchor: .bottom)
        }
    }

    /// Where the person stands in the recovery: the first step is the one on screen.
    private var stepsCard: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            Text("Les étapes")
                .font(PulpeTypography.metricLabel)
                .foregroundStyle(Color.textSecondary)
            FormCard {
                ForEach(Array(steps.enumerated()), id: \.offset) { index, title in
                    if index > 0 { FormRowDivider() }
                    stepRow(number: index + 1, title: title, isCurrent: index == 0)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func stepRow(number: Int, title: String, isCurrent: Bool) -> some View {
        HStack(spacing: DesignTokens.Spacing.md) {
            Text("\(number)")
                .font(PulpeTypography.metricLabel)
                .monospacedDigit()
                .foregroundStyle(isCurrent ? Color.accentInk : Color.textSecondary)
                .frame(width: DesignTokens.Entry.stepBadge, height: DesignTokens.Entry.stepBadge)
                .background(
                    isCurrent ? Color.accentWash : Color.surfaceContainerHigh,
                    in: .rect(cornerRadius: DesignTokens.CornerRadius.sm)
                )
            Text(title)
                .font(isCurrent ? PulpeTypography.rowTitle : PulpeTypography.rowTitleRegular)
                .foregroundStyle(Color.textPrimary)
            Spacer(minLength: 0)
        }
        .frame(minHeight: DesignTokens.ListRow.minHeight)
    }

    private var steps: [String] {
        [
            AppLocale.string("Ta clé de récupération"),
            AppLocale.string("Nouveau code, deux fois"),
            AppLocale.string("Nouvelle clé à noter")
        ]
    }

    private var recoveryKeyInput: some View {
        RecoveryKeyInputField(
            text: Binding(
                get: { viewModel.recoveryKeyInput },
                set: { viewModel.updateRecoveryKey($0) }
            ),
            isFocused: $recoveryKeyFocus
        )
    }

    private var continueButton: some View {
        Button("Continuer") {
            viewModel.submitRecoveryKey()
        }
        .disabled(!viewModel.isRecoveryKeyValid)
        .primaryButtonStyle(isEnabled: viewModel.isRecoveryKeyValid)
    }

    // MARK: - PIN Steps

    func pinStep(title: String, subtitle: String?, density: PinDensity) -> some View {
        VStack(spacing: 0) {
            VStack(spacing: DesignTokens.Spacing.sm) {
                Text(title)
                    .font(PulpeTypography.onboardingTitle)
                    .foregroundStyle(Color.textPrimary)

                if let subtitle {
                    Text(subtitle)
                        .font(PulpeTypography.stepSubtitle)
                        .foregroundStyle(Color.textSecondary)
                }
            }

            Spacer().frame(height: density.gap(DesignTokens.Spacing.sectionGap))

            PinDotsErrorView(
                enteredCount: viewModel.digits.count,
                maxDigits: viewModel.pinLength,
                isError: viewModel.isError,
                errorMessage: viewModel.errorMessage
            )

            // The dots already reserve a line for the error, so a small gap is enough here.
            Spacer().frame(height: density.gap(DesignTokens.Spacing.lg))

            NumpadView(
                onDigit: { viewModel.appendDigit($0) },
                onDelete: { viewModel.deleteLastDigit() },
                isDisabled: viewModel.isProcessing || viewModel.isError
            )

            Spacer().frame(height: density.gap(DesignTokens.Spacing.xxl))

            Button("Revenir") {
                viewModel.goBack()
            }
            .font(PulpeTypography.labelLarge)
            .foregroundStyle(Color.pulpePrimary)
            .frame(minHeight: DesignTokens.TapTarget.minimum)
        }
    }

    // MARK: - Processing Step

    private var processingStep: some View {
        PinProcessingView(
            title: AppLocale.string("Récupération en cours..."),
            subtitle: AppLocale.string("Je protège tes données avec ton nouveau code")
        )
    }

    private var contactSupportLink: some View {
        HStack(spacing: DesignTokens.Spacing.xs) {
            Text("Tu n'as plus ta clé ?")
                .foregroundStyle(Color.textSecondary)
            Link("Contacter le support", destination: AppURLs.support)
                .fontWeight(.semibold)
                .foregroundStyle(Color.pulpePrimary)
                .frame(minHeight: DesignTokens.TapTarget.minimum)
                .contentShape(Rectangle())
                .accessibilityIdentifier("contactSupportLink")
        }
        .font(PulpeTypography.subheadline)
    }

    private var recoveryKeySheetItemBinding: Binding<RecoveryKeySheetItem?> {
        Binding<RecoveryKeySheetItem?>(
            get: {
                guard viewModel.showRecoverySheet, let key = viewModel.newRecoveryKey else { return nil }
                return RecoveryKeySheetItem(recoveryKey: key)
            },
            set: { item in
                guard item == nil else { return }
                viewModel.showRecoverySheet = false
            }
        )
    }
}

// MARK: - Preview

#Preview {
    PinRecoveryView(
        onComplete: {},
        onCancel: {},
        onSessionExpired: {}
    )
}
