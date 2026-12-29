import OSLog
import SwiftUI

/// Split out of `PinRecoveryView.swift`: co-located, it pushed that file past
/// the 500-line ceiling SwiftLint enforces in strict mode.
@Observable @MainActor
final class PinRecoveryViewModel {
    // MARK: - Public State

    private(set) var step: RecoveryStep = .enterRecoveryKey
    var digits: [Int] { entry.digits }
    var isProcessing: Bool { entry.isSubmitting }
    var isError: Bool { entry.isError }
    var errorMessage: String? { entry.errorMessage }
    var hapticError: Bool { entry.hapticError }
    private(set) var requiresReauthentication = false
    private(set) var newRecoveryKey: String?
    private(set) var hapticSuccess = false
    private(set) var hapticStepAdvance = false
    var showRecoverySheet = false
    var showRecoveryKeyWarning = false
    var recoveryKeyInput = ""

    let pinLength = PinConstants.length

    var isRecoveryKeyValid: Bool {
        RecoveryKeyFormatter.strip(recoveryKey).count == RecoveryKeyFormatter.strippedKeyCharacterCount
    }

    // MARK: - Private

    private var recoveryKey = ""
    private var firstPin: String?
    private let entry = PinDigitEntry()
    private let cryptoService: any PinCryptoKeyDerivation
    private let encryptionAPI: any PinEncryptionRecovery
    private let clientKeyManager: any PinClientKeyStorage

    // MARK: - Init

    init(
        cryptoService: any PinCryptoKeyDerivation = CryptoService.shared,
        encryptionAPI: any PinEncryptionRecovery = EncryptionAPI.shared,
        clientKeyManager: any PinClientKeyStorage = ClientKeyManager.shared
    ) {
        self.cryptoService = cryptoService
        self.encryptionAPI = encryptionAPI
        self.clientKeyManager = clientKeyManager
    }

    // MARK: - Recovery Key Actions

    func updateRecoveryKey(_ input: String) {
        // The field writes its own value back when it opens: that is not typing, and it would
        // erase the error of a failed recovery (`isError`) before anyone reads it.
        guard !isError || input != recoveryKeyInput else { return }

        if RecoveryKeyFormatter.containsInvalidCharacters(input) {
            entry.errorMessage = AppLocale.string("Ta clé contient des caractères invalides")
        } else {
            entry.errorMessage = nil
        }

        let formatted = RecoveryKeyFormatter.format(input)
        recoveryKeyInput = formatted
        recoveryKey = RecoveryKeyFormatter.strip(formatted)
    }

    func submitRecoveryKey() {
        guard isRecoveryKeyValid else { return }
        step = .createPin
        entry.errorMessage = nil
        requiresReauthentication = false
    }

    // MARK: - PIN Input Actions

    func appendDigit(_ digit: Int) {
        entry.append(digit, submit: handlePinComplete)
    }

    func deleteLastDigit() {
        entry.deleteLast()
    }

    func goBack() {
        switch step {
        case .createPin:
            recoveryKeyInput = ""
            recoveryKey = ""
            step = .enterRecoveryKey
            entry.clear()
            firstPin = nil
        case .confirmPin:
            step = .createPin
            entry.clear()
        default:
            break
        }
        entry.clearError()
    }

    // MARK: - PIN Flow

    private func handlePinComplete() async {
        switch step {
        case .createPin:
            firstPin = entry.pin
            step = .confirmPin
            entry.clear()
            hapticStepAdvance.toggle()
        case .confirmPin:
            if entry.pin == firstPin {
                await executeRecovery()
            } else {
                entry.showError(AppLocale.string("Les codes ne correspondent pas"))
            }
        default:
            break
        }
    }

    // MARK: - Recovery Execution

    private func executeRecovery() async {
        step = .processing
        requiresReauthentication = false

        guard let pin = firstPin else { return }

        do {
            // 1. Derive new clientKey from new PIN
            let result = try await PinValidation.derive(
                pin: pin,
                cryptoService: cryptoService,
                encryptionAPI: encryptionAPI
            )

            // 2. Recover with recovery key + new clientKey
            try await encryptionAPI.recover(
                recoveryKey: recoveryKey,
                newClientKeyHex: result.clientKeyHex
            )

            // 3. Store new clientKey
            await clientKeyManager.store(result.clientKeyHex, enableBiometric: false)

            // 5. Generate new recovery key (non-blocking)
            await generateNewRecoveryKey()

            firstPin = nil
            hapticSuccess.toggle()
        } catch let error as APIError {
            handleRecoveryError(error)
        } catch {
            retryFromCurrentStep()
            entry.showError(AppLocale.string("Une erreur est survenue, réessaie"))
        }
    }

    private func generateNewRecoveryKey() async {
        do {
            let key = try await encryptionAPI.regenerateRecoveryKey()
            newRecoveryKey = key
            showRecoverySheet = true
        } catch {
            Logger.encryption.warning("Recovery key setup failed after recovery: \(error.localizedDescription)")
            newRecoveryKey = nil
            showRecoverySheet = false
            showRecoveryKeyWarning = true
        }
    }

    // MARK: - Error Handling

    private func handleRecoveryError(_ error: APIError) {
        switch error {
        case .unauthorized, .forbidden:
            requiresReauthentication = true
            step = .confirmPin
            entry.clear()
            entry.showError(AppLocale.string("Ta session a expiré, reconnecte-toi"))
        case .recoveryKeyInvalid:
            resetToRecoveryKeyStep()
            entry.showError(AppLocale.string("Clé de récupération invalide, vérifie que tu as bien copié la clé"))
        case .validationError:
            resetToRecoveryKeyStep()
            entry.showError(AppLocale.string("Clé de récupération invalide, vérifie que tu as bien copié la clé"))
        case .rateLimited:
            retryFromCurrentStep()
            entry.showError(AppLocale.string("Trop de tentatives, patiente un moment"))
        case .networkError:
            retryFromCurrentStep()
            entry.showError(AppLocale.string("Erreur de connexion, réessaie"))
        default:
            retryFromCurrentStep()
            entry.showError(AppLocale.string("Une erreur est survenue, réessaie"))
        }
    }

    private func retryFromCurrentStep() {
        step = .confirmPin
        entry.clear()
        // Keep firstPin and recoveryKey intact — user can retry without re-entering
    }

    private func resetToRecoveryKeyStep() {
        recoveryKeyInput = ""
        recoveryKey = ""
        step = .enterRecoveryKey
        entry.clear()
        firstPin = nil
        requiresReauthentication = false
    }
}
