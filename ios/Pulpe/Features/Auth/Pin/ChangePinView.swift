import OSLog
import SwiftUI

// MARK: - Step

enum ChangePinStep: Equatable {
    case enterOldPin
    case enterNewPin
    case processing
}

// MARK: - View

struct ChangePinView: View {
    let onSuccess: () -> Void

    @State private var viewModel = ChangePinViewModel()
    @Environment(AppState.self) private var appState

    var body: some View {
        PinFittingLayout(regularHeight: DesignTokens.Numpad.regularHeightWithoutLogout) {
            content($0, step: viewModel.step)
        }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .pulpeBackground()
            .barTitle("Code PIN")
            .sensoryFeedback(.error, trigger: viewModel.hapticError)
            .sensoryFeedback(.success, trigger: viewModel.hapticSuccess)
            .onAppear { viewModel.biometricEnabled = appState.biometricEnabled }
            .sheet(item: recoveryKeySheetBinding) { item in
                RecoveryKeySheet(recoveryKey: item.recoveryKey) {
                    viewModel.clearRecoveryKey()
                    onSuccess()
                }
            }
            .onChange(of: viewModel.completedWithoutRecovery) { _, completed in
                if completed { onSuccess() }
            }
    }

    // MARK: - Content

    func content(_ density: PinDensity, step: ChangePinStep) -> some View {
        VStack(spacing: 0) {
            Spacer(minLength: density.gap(DesignTokens.Spacing.sm))

            switch step {
            case .enterOldPin:
                pinStep(title: AppLocale.string("Saisis ton ancien code PIN"), density: density)
            case .enterNewPin:
                pinStep(title: AppLocale.string("Nouveau code PIN"), density: density, onBack: viewModel.goBack)
            case .processing:
                processingStep
            }

            Spacer().frame(height: density.gap(DesignTokens.Spacing.lg))
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
    }

    // MARK: - PIN Step

    private func pinStep(title: String, density: PinDensity, onBack: (() -> Void)? = nil) -> some View {
        VStack(spacing: 0) {
            VStack(spacing: DesignTokens.Spacing.sm) {
                Text(title)
                    .font(PulpeTypography.onboardingTitle)
                    .foregroundStyle(Color.textPrimary)

                Text(viewModel.stepLabel)
                    .font(PulpeTypography.stepSubtitle)
                    .foregroundStyle(Color.textSecondary)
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

            if let onBack {
                Button("Revenir", action: onBack)
                .font(PulpeTypography.labelLarge)
                .foregroundStyle(Color.pulpePrimary)
                .frame(minHeight: DesignTokens.TapTarget.minimum)
                .accessibilityHint("Revenir à l'étape précédente")
            }
        }
    }

    // MARK: - Processing Step

    private var processingStep: some View {
        PinProcessingView(
            title: AppLocale.string("Changement en cours..."),
            subtitle: AppLocale.string("Je protège tes données avec ton nouveau code")
        )
    }

    // MARK: - Recovery Key Sheet Binding

    private var recoveryKeySheetBinding: Binding<RecoveryKeySheetItem?> {
        Binding<RecoveryKeySheetItem?>(
            get: {
                guard let key = viewModel.recoveryKey else { return nil }
                return RecoveryKeySheetItem(recoveryKey: key)
            },
            set: { item in
                guard item == nil else { return }
                viewModel.clearRecoveryKey()
            }
        )
    }
}

// MARK: - ViewModel

@Observable @MainActor
final class ChangePinViewModel {
    // MARK: - Public State

    private(set) var step: ChangePinStep = .enterOldPin
    private(set) var digits: [Int] = []
    private(set) var isError = false
    private(set) var errorMessage: String?
    private(set) var isProcessing = false
    private(set) var hapticSuccess = false
    private(set) var hapticError = false
    private(set) var recoveryKey: String?
    private(set) var completedWithoutRecovery = false

    let pinLength = PinConstants.length

    var stepLabel: String {
        switch step {
        case .enterOldPin: AppLocale.string("Étape 1 sur 2")
        case .enterNewPin: AppLocale.string("Étape 2 sur 2")
        case .processing: ""
        }
    }

    var biometricEnabled = false

    private var pinString: String {
        digits.map(String.init).joined()
    }

    // MARK: - Private

    private static let logger = Logger(subsystem: "com.pulpe.app", category: "ChangePinViewModel")
    private var oldClientKeyHex: String?
    private var cachedSalt: EncryptionSaltResponse?
    private var errorResetTask: Task<Void, Never>?
    private let cryptoService: any PinCryptoKeyDerivation
    private let encryptionAPI: any PinEncryptionChangePin
    private let clientKeyManager: any PinClientKeyStorage

    // MARK: - Init

    init(
        cryptoService: any PinCryptoKeyDerivation = CryptoService.shared,
        encryptionAPI: any PinEncryptionChangePin = EncryptionAPI.shared,
        clientKeyManager: any PinClientKeyStorage = ClientKeyManager.shared
    ) {
        self.cryptoService = cryptoService
        self.encryptionAPI = encryptionAPI
        self.clientKeyManager = clientKeyManager
    }

    // MARK: - Actions

    func appendDigit(_ digit: Int) {
        guard digits.count < pinLength, !isProcessing, !isError else { return }
        digits.append(digit)

        guard digits.count == pinLength else { return }
        // Locks the numpad for the whole auto-submission, settle beat included.
        isProcessing = true
        Task { await autoSubmit() }
    }

    func deleteLastDigit() {
        guard !digits.isEmpty, !isProcessing else { return }
        digits.removeLast()
        clearError()
    }

    /// Lets the last dot land on screen before the step swaps or the error
    /// fires — the beat the validate button used to provide.
    private func autoSubmit() async {
        defer { isProcessing = false }
        try? await Task.sleep(for: DesignTokens.Animation.pinAutoSubmitSettle)
        await handlePinComplete()
    }

    // MARK: - Flow

    private func handlePinComplete() async {
        switch step {
        case .enterOldPin:
            await validateOldPin()
        case .enterNewPin:
            await executeChangePin()
        case .processing:
            break
        }
    }

    func goBack() {
        guard !isProcessing else { return }
        step = .enterOldPin
        digits = []
        oldClientKeyHex = nil
        cachedSalt = nil
        clearError()
    }

    // MARK: - Old PIN Validation

    private func validateOldPin() async {
        defer { isProcessing = false }

        do {
            let result = try await PinValidation.deriveValidateAndStore(
                pin: pinString,
                cryptoService: cryptoService,
                encryptionAPI: encryptionAPI,
                clientKeyManager: clientKeyManager
            )
            oldClientKeyHex = result.clientKeyHex
            cachedSalt = result.saltResponse
            hapticSuccess.toggle()
            withAnimation(DesignTokens.Animation.stepTransition) {
                step = .enterNewPin
                digits = []
            }
        } catch let error as APIError {
            handleAPIError(error)
        } catch let error as CryptoServiceError {
            handleCryptoError(error)
        } catch {
            showError(AppLocale.string("Erreur inattendue, réessaie"))
        }
    }

    // MARK: - Change PIN Execution

    private func executeChangePin() async {
        guard let oldClientKeyHex, let cachedSalt else { return }

        step = .processing
        defer { isProcessing = false }

        var newClientKeyHex: String?

        do {
            let result = try await PinValidation.derive(
                pin: pinString,
                cachedSalt: cachedSalt,
                cryptoService: cryptoService
            )

            guard result.clientKeyHex != oldClientKeyHex else {
                step = .enterNewPin
                digits = []
                showError(AppLocale.string("Le nouveau code doit être différent"))
                return
            }

            newClientKeyHex = result.clientKeyHex

            let response = try await encryptionAPI.changePin(
                oldClientKeyHex: oldClientKeyHex,
                newClientKeyHex: result.clientKeyHex
            )

            await completeChangePin(clientKeyHex: result.clientKeyHex)
            recoveryKey = response.recoveryKey
        } catch let error as APIError {
            if case .rekeyPartialFailure = error, let newKey = newClientKeyHex {
                Self.logger.warning("Rekey partial failure: persisting new key")
                await completeChangePin(clientKeyHex: newKey)
                completedWithoutRecovery = true
            } else {
                step = .enterNewPin
                handleAPIError(error)
            }
        } catch let error as CryptoServiceError {
            step = .enterNewPin
            handleCryptoError(error)
        } catch {
            self.oldClientKeyHex = nil
            self.cachedSalt = nil
            step = .enterNewPin
            showError(AppLocale.string("Erreur inattendue, réessaie"))
        }
    }

    // MARK: - Completion

    private func completeChangePin(clientKeyHex: String) async {
        await clientKeyManager.store(clientKeyHex, enableBiometric: biometricEnabled)
        oldClientKeyHex = nil
        cachedSalt = nil
        hapticSuccess.toggle()
        AnalyticsService.shared.capture(.pinChanged)
    }

    // MARK: - Error Handling

    private func handleAPIError(_ error: APIError) {
        Self.logger.warning("API error during PIN change: \(String(describing: error))")
        showError(error.pinValidationMessage)
    }

    private func handleCryptoError(_ error: CryptoServiceError) {
        Self.logger.error("Crypto error during PIN change: \(String(describing: error))")
        showError(error.pinUserMessage)
    }

    private func showError(_ message: String) {
        errorMessage = message
        isError = true
        digits = []
        hapticError.toggle()

        errorResetTask?.cancel()
        errorResetTask = Task {
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled else { return }
            clearError()
        }
    }

    func clearRecoveryKey() {
        recoveryKey = nil
    }

    private func clearError() {
        isError = false
        errorMessage = nil
    }
}

// MARK: - Preview

#Preview {
    ChangePinView(onSuccess: {})
        .environment(AppState())
}
