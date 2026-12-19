import OSLog
import SwiftUI

// MARK: - View

struct PinEntryView: View {
    // Computed, not stored: a `static let` would freeze the language of the first
    // access and survive a language change made later in the same session.
    static func pinEntryTitle(firstName: String) -> String {
        firstName.isEmpty ? AppLocale.string("Bonjour") : AppLocale.string("Bonjour, \(firstName)")
    }
    static var forgotPinLabel: String { AppLocale.string("Code PIN oublié ?") }

    let firstName: String
    let onSuccess: () -> Void
    var onBiometric: (() -> Void)?
    var autoTriggersBiometric = true
    let onForgotPin: () -> Void
    let onLogout: () async -> Void

    @State private var viewModel = PinEntryViewModel()
    @State private var hasTriggeredAutoBiometric = false

    var body: some View {
        // At the largest text sizes the numpad no longer fits: the page scrolls instead of
        // pushing « Se déconnecter » under the Dynamic Island and « Code PIN oublié ? » off screen.
        GeometryReader { proxy in
            ScrollView {
                content.frame(minHeight: proxy.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .pulpeBackground()
        .accessibilityIdentifier("pinEntryRoot")
        .sensoryFeedback(.error, trigger: viewModel.hapticError)
        .sensoryFeedback(.success, trigger: viewModel.hapticSuccess)
        .onChange(of: viewModel.authenticated) { _, authenticated in
            if authenticated { onSuccess() }
        }
        .onAppear {
            triggerAutoBiometricIfNeeded()
        }
        // Coming back from « Code oublié » with its keyboard still up would squeeze the
        // numpad screen under the Dynamic Island; this screen never uses the keyboard.
        .ignoresForeignKeyboardInset()
    }

    // MARK: - Content

    private var content: some View {
        VStack(spacing: 0) {
            logoutButton
            Spacer()
            headerSection
            Spacer().frame(height: DesignTokens.Spacing.sectionGap)
            dotsSection
            // The dots already reserve a line for the error, so a small gap is enough here.
            Spacer().frame(height: DesignTokens.Spacing.lg)
            NumpadView(
                onDigit: { viewModel.appendDigit($0) },
                onDelete: { viewModel.deleteLastDigit() },
                onBiometric: onBiometric,
                isDisabled: viewModel.isValidating
            )
            Spacer().frame(height: DesignTokens.Spacing.xxl)
            forgotPinLink
            Spacer().frame(height: DesignTokens.Spacing.lg)
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
    }

    // MARK: - Logout Button

    private var logoutButton: some View {
        HStack {
            Spacer()
            Button {
                Task { await onLogout() }
            } label: {
                Text("Se déconnecter")
                    .font(PulpeTypography.labelLarge)
                    .foregroundStyle(Color.pulpePrimary)
                    .frame(minHeight: DesignTokens.TapTarget.minimum)
            }
            .disabled(viewModel.isValidating)
        }
        .padding(.top, DesignTokens.Spacing.md)
    }

    // MARK: - Header

    private var headerSection: some View {
        VStack(spacing: DesignTokens.Spacing.md) {
            ProfileAvatar(
                firstName: firstName,
                email: nil,
                avatarUrl: nil,
                diameter: DesignTokens.Control.statusDiscCompact,
                background: .accentWash,
                foreground: .accentInk,
                font: PulpeTypography.pinInitial
            )
            .accessibilityHidden(true)

            Text(Self.pinEntryTitle(firstName: firstName))
                .font(PulpeTypography.onboardingTitle)
                .tracking(DesignTokens.Tracking.pinTitle)
                .foregroundStyle(Color.textPrimary)

            Text("Saisis ton code pour ouvrir ton budget.")
                .font(PulpeTypography.callout)
                .foregroundStyle(Color.textSecondary)
        }
    }

    // MARK: - Dots + Error

    private var dotsSection: some View {
        PinDotsErrorView(
            enteredCount: viewModel.digits.count,
            maxDigits: viewModel.pinLength,
            isError: viewModel.isError,
            errorMessage: viewModel.errorMessage,
            isValidating: viewModel.isValidating
        )
    }

    // MARK: - Forgot PIN

    private var forgotPinLink: some View {
        Button {
            onForgotPin()
        } label: {
            Text(Self.forgotPinLabel)
                .font(PulpeTypography.labelLarge)
                .foregroundStyle(Color.pulpePrimary)
        }
        .frame(minHeight: DesignTokens.TapTarget.minimum)
        .contentShape(Rectangle())
        .disabled(viewModel.isValidating)
    }

    private func triggerAutoBiometricIfNeeded() {
        guard autoTriggersBiometric, !hasTriggeredAutoBiometric else { return }
        guard onBiometric != nil else { return }

        hasTriggeredAutoBiometric = true
        onBiometric?()
    }
}

// MARK: - ViewModel

@Observable @MainActor
final class PinEntryViewModel {
    // MARK: - Public State

    private(set) var digits: [Int] = []
    private(set) var isValidating = false
    private(set) var isError = false
    private(set) var errorMessage: String?
    private(set) var authenticated = false
    private(set) var hapticSuccess = false
    private(set) var hapticError = false

    let pinLength = PinConstants.length

    // MARK: - Private

    private let cryptoService: any PinCryptoKeyDerivation
    private let encryptionAPI: any PinEncryptionValidation
    private let clientKeyManager: any PinClientKeyStorage

    // MARK: - Init

    init(
        cryptoService: any PinCryptoKeyDerivation = CryptoService.shared,
        encryptionAPI: any PinEncryptionValidation = EncryptionAPI.shared,
        clientKeyManager: any PinClientKeyStorage = ClientKeyManager.shared
    ) {
        self.cryptoService = cryptoService
        self.encryptionAPI = encryptionAPI
        self.clientKeyManager = clientKeyManager
    }

    // MARK: - Actions

    func appendDigit(_ digit: Int) {
        guard digits.count < pinLength, !isValidating else { return }
        // The wrong-code message stays until the next try begins (board « PIN · erreur »).
        clearError()
        digits.append(digit)

        if digits.count == pinLength {
            isValidating = true
            Task { await validatePin() }
        }
    }

    func deleteLastDigit() {
        guard !digits.isEmpty, !isValidating else { return }
        digits.removeLast()
        clearError()
    }

    // MARK: - Validation

    private func validatePin() async {
        defer { isValidating = false }

        let validationStart = ContinuousClock.now
        let pin = digits.map(String.init).joined()

        do {
            _ = try await PinValidation.deriveValidateAndStore(
                pin: pin,
                cryptoService: cryptoService,
                encryptionAPI: encryptionAPI,
                clientKeyManager: clientKeyManager
            )

            // Ensure at least one full pulse cycle is visible.
            // try?: PIN already verified — don't block auth if task is cancelled.
            let elapsed = ContinuousClock.now - validationStart
            let minimumPulseTime: Duration = .seconds(DesignTokens.Animation.pulseDuration)
            if elapsed < minimumPulseTime {
                try? await Task.sleep(for: minimumPulseTime - elapsed)
            }

            hapticSuccess.toggle()
            AnalyticsService.shared.capture(.pinEntered)
            authenticated = true
        } catch let error as APIError {
            handleAPIError(error)
        } catch let error as CryptoServiceError {
            handleCryptoError(error)
        } catch {
            showError(AppLocale.string("Erreur inattendue, réessaie"))
        }
    }

    // MARK: - Error Handling

    private func handleAPIError(_ error: APIError) {
        showError(error.pinValidationMessage)
    }

    private func handleCryptoError(_ error: CryptoServiceError) {
        showError(error.pinUserMessage)
    }

    private func showError(_ message: String) {
        errorMessage = message
        isError = true
        digits = []
        hapticError.toggle()
    }

    private func clearError() {
        isError = false
        errorMessage = nil
    }
}

// MARK: - Preview

#Preview {
    PinEntryView(
        firstName: "Maxime",
        onSuccess: {},
        onForgotPin: {},
        onLogout: {}
    )
}
