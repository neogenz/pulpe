import OSLog

@Observable @MainActor
final class BiometricManager {
    enum EnrollmentSource: String, Sendable {
        case automatic
        case manual
    }

    // MARK: - Public State

    var isEnabled: Bool = false {
        didSet {
            guard !isHydrating else { return }
            saveTask?.cancel()
            saveTask = Task(name: "BiometricManager.savePreference") {
                await preferenceStore.save(isEnabled)
            }
        }
    }

    var credentialsAvailable = false {
        didSet { credentialsRevision &+= 1 }
    }

    // MARK: - Private State

    private var preferenceLoaded = false
    private var isHydrating = false
    private var isEnrollmentInFlight = false
    private var saveTask: Task<Void, Never>?
    private var credentialsRevision = 0

    private func enrollmentDebug(
        _ code: String,
        source: EnrollmentSource,
        reason: String,
        outcome: String
    ) {
        #if DEBUG
        let message = "[AUTH_BIO_ENROLL_\(code)] " +
            "source=\(source.rawValue) " +
            "reason=\(reason) " +
            "outcome=\(outcome) " +
            "inFlight=\(isEnrollmentInFlight)"
        Logger.auth.debug("\(message, privacy: .public)")
        #endif
    }

    // MARK: - Dependencies

    private let preferenceStore: BiometricPreferenceStore
    private let clientKeyManager: ClientKeyManager
    private let capability: @Sendable () -> Bool
    private let _authenticate: @Sendable () async throws -> Void
    private let _storeKey: @Sendable () async -> Bool
    private let _resolveKey: @Sendable () async -> String?
    private let _validateKey: @Sendable (String) async -> Bool
    private let _credentialsAvailability: @Sendable () async -> Bool

    // MARK: - Init

    init(
        preferenceStore: BiometricPreferenceStore,
        clientKeyManager: ClientKeyManager,
        capability: @Sendable @escaping () -> Bool,
        authenticate: @Sendable @escaping () async throws -> Void,
        storeKey: (@Sendable () async -> Bool)? = nil,
        resolveKey: @Sendable @escaping () async -> String?,
        validateKey: @Sendable @escaping (String) async -> Bool,
        credentialsAvailability: (@Sendable () async -> Bool)? = nil
    ) {
        self.preferenceStore = preferenceStore
        self.clientKeyManager = clientKeyManager
        self.capability = capability
        _authenticate = authenticate
        _storeKey = storeKey ?? { [clientKeyManager] in
            await clientKeyManager.enableBiometric()
        }
        _resolveKey = resolveKey
        _validateKey = validateKey
        _credentialsAvailability = credentialsAvailability ?? { [clientKeyManager] in
            await clientKeyManager.hasBiometricKey()
        }
    }

    // MARK: - Preference Loading

    func loadPreference() async {
        guard !preferenceLoaded else { return }
        let revision = credentialsRevision
        let storedPreference = await preferenceStore.load()
        let storedCredentialsAvailable: Bool
        if storedPreference {
            storedCredentialsAvailable = await _credentialsAvailability()
        } else {
            storedCredentialsAvailable = false
        }
        isHydrating = true
        isEnabled = storedPreference
        isHydrating = false
        // A concurrent invalidation (e.g. session expiry) during the keychain probes
        // only affects credential availability — the stored user preference still
        // applies, so always hydrate `isEnabled` and let the fresher writer win on
        // `credentialsAvailable` (a stale `true` must never overwrite it).
        credentialsAvailable = revision == credentialsRevision && storedCredentialsAvailable
        preferenceLoaded = true
    }

    /// Force-set `isEnabled` without triggering the didSet persistence.
    /// Used by reinstall detection to clear stale keychain state.
    func hydrate(_ value: Bool) {
        isHydrating = true
        isEnabled = value
        isHydrating = false
        if !value {
            credentialsAvailable = false
        }
    }

    // MARK: - Enable / Disable

    @discardableResult
    func enable(
        source: EnrollmentSource = .manual,
        reason: String = "unspecified"
    ) async -> Bool {
        guard capability() else {
            enrollmentDebug("SKIP", source: source, reason: reason, outcome: "capability_unavailable")
            return false
        }
        guard !isEnabled else {
            enrollmentDebug("SKIP", source: source, reason: reason, outcome: "already_enabled")
            return true
        }
        guard !isEnrollmentInFlight else {
            enrollmentDebug("SKIP", source: source, reason: reason, outcome: "enrollment_in_flight")
            return false
        }

        isEnrollmentInFlight = true
        enrollmentDebug("START", source: source, reason: reason, outcome: "attempting")
        defer {
            isEnrollmentInFlight = false
        }

        do {
            try await _authenticate()
        } catch {
            Logger.auth.info("enableBiometric: user denied biometric prompt")
            enrollmentDebug("END", source: source, reason: reason, outcome: "authenticate_failed")
            return false
        }

        let clientKeyStored = await _storeKey()
        guard clientKeyStored else {
            enrollmentDebug("END", source: source, reason: reason, outcome: "client_key_save_failed")
            return false
        }

        isEnabled = true
        credentialsAvailable = true
        enrollmentDebug("END", source: source, reason: reason, outcome: "success")
        return true
    }

    func disable() async {
        await clientKeyManager.disableBiometric()
        isEnabled = false
        credentialsAvailable = false
    }

    // MARK: - Biometric Unlock

    func attemptUnlock() async -> Bool {
        guard isEnabled else { return false }
        guard let clientKeyHex = await _resolveKey() else { return false }

        guard await _validateKey(clientKeyHex) else {
            Logger.auth.warning("attemptBiometricUnlock: stale biometric key detected, clearing")
            await handleStaleKey()
            return false
        }
        return true
    }

    // MARK: - Key Resolution & Validation (used by AppState auth flows)

    func resolveKey() async -> String? {
        await _resolveKey()
    }

    func validateKey(_ clientKeyHex: String) async -> Bool {
        await _validateKey(clientKeyHex)
    }

    // MARK: - Capability

    func canEnroll() -> Bool {
        capability()
    }

    // MARK: - Post-Auth Sync

    /// Re-creates the biometric client-key slot after PIN authentication.
    func syncAfterAuth() async -> Bool {
        guard isEnabled else { return true }
        if await _storeKey() {
            credentialsAvailable = true
            return true
        }
        Logger.auth.warning("biometric client-key reactivation incomplete")
        credentialsAvailable = false
        return false
    }

    // MARK: - Session Expired

    func handleSessionExpired() async {
        await clientKeyManager.clearAll()
        credentialsAvailable = false
    }

    // MARK: - Stale Key

    func handleStaleKey() async {
        await clientKeyManager.clearAll()
        isEnabled = false
        credentialsAvailable = false
    }

    // MARK: - Default Closure Factories

    static func defaultResolveKey(
        _ clientKeyManager: ClientKeyManager
    ) -> @Sendable () async -> String? {
        { [clientKeyManager] in
            do {
                return try await clientKeyManager.resolveViaBiometric()
            } catch {
                Logger.auth.debug("Biometric foreground unlock failed: \(error.localizedDescription)")
                return nil
            }
        }
    }

    static func defaultValidateKey(
        _ encryptionAPI: EncryptionAPI
    ) -> @Sendable (String) async -> Bool {
        { [encryptionAPI] clientKeyHex in
            do {
                try await encryptionAPI.validateKey(clientKeyHex)
                return true
            } catch let error as APIError where isValidationIncomplete(error) {
                // The validate-key check could not be COMPLETED. Tolerate so the
                // already-locally-passed Face ID unlock proceeds, instead of wiping the client
                // key + disabling biometric (PUL-280). APIClient wraps every URLSession failure
                // into APIError.networkError, so a raw URLError never surfaces here.
                Logger.auth.info("Biometric key validation skipped: \(error.localizedDescription)")
                return true
            } catch is URLError {
                // Defensive: a raw URLError would only escape if thrown outside APIClient.
                Logger.auth.info("Biometric key validation skipped (network unavailable)")
                return true
            } catch {
                // Any definitive server verdict (clientKeyInvalid, forbidden, serverError,
                // unauthorized, …) means the server WAS reachable and rejected the key.
                // Treat the key as stale → PIN. Never tolerate a real bad-key verdict.
                Logger.auth.warning("Biometric client key validation failed: \(error.localizedDescription)")
                return false
            }
        }
    }

    /// Tolerate biometric key-validation ONLY when the check could not be COMPLETED —
    /// never on a server verdict. Three cases qualify:
    ///
    /// - `.networkError`: APIClient wraps every URLSession failure into it, including a
    ///   cancelled in-flight request from a foreground bounce (URLError.cancelled) — races
    ///   and transport events, not verdicts (PUL-280).
    /// - `.maintenance`: the 503 the maintenance middleware returns for every route. The
    ///   server is reachable but deliberately unavailable, so it never even looked at the
    ///   key. Reading it as a verdict wiped the client key and disabled Face ID for every
    ///   biometric user, on every maintenance window (PUL-337).
    /// - `.rateLimited`: validate-key accepts 5 calls per minute, wrong PIN codes and other
    ///   devices included. Past that the server answers 429 before looking at the key.
    ///
    /// A genuine bad-key verdict is always `clientKeyInvalid` (HTTP 400), so it correctly
    /// falls through to `return false`.
    nonisolated private static func isValidationIncomplete(_ error: APIError) -> Bool {
        switch error {
        case .networkError, .maintenance, .rateLimited: true
        default: false
        }
    }
}
