import Foundation

/// Protocol for persisting the user's explicit biometric opt-out preference.
protocol BiometricOptOutStoring: Sendable {
    func loadOptOut() -> Bool
    func saveOptOut(_ value: Bool)
}

/// UserDefaults-backed implementation. Thread-safe per Apple documentation.
struct UserDefaultsBiometricOptOutStore: BiometricOptOutStoring {
    private static let key = "pulpe-biometric-user-explicitly-disabled"

    func loadOptOut() -> Bool {
        UserDefaults.standard.bool(forKey: Self.key)
    }

    func saveOptOut(_ value: Bool) {
        UserDefaults.standard.set(value, forKey: Self.key)
    }
}

/// Remembers that the user turned Face ID off: the prompt after a PIN then no longer shows by itself.
@MainActor
final class BiometricAutomaticEnrollmentPolicy {
    private(set) var userExplicitlyDisabled: Bool
    private let optOutStore: any BiometricOptOutStoring

    init(optOutStore: any BiometricOptOutStoring = UserDefaultsBiometricOptOutStore()) {
        self.optOutStore = optOutStore
        self.userExplicitlyDisabled = optOutStore.loadOptOut()
    }

    /// Mark that the user explicitly opted out of biometric. Persisted across app launches.
    func markUserExplicitlyDisabled() {
        userExplicitlyDisabled = true
        optOutStore.saveOptOut(true)
    }

    /// Clear the explicit opt-out flag (called when user manually re-enables biometric).
    func clearUserExplicitlyDisabled() {
        userExplicitlyDisabled = false
        optOutStore.saveOptOut(false)
    }
}
