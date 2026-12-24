/// What a screen or a server answer reports to `AppState.send(_:)`.
enum AppFlowEvent: Equatable, Sendable {
    /// The API answered 503 maintenance.
    case maintenanceDetected

    /// The API answered an unrecoverable 401.
    case sessionExpired

    case logoutRequested

    case pinEntrySucceeded
    case biometricUnlockSucceeded

    /// « PIN oublié ? »
    case recoveryInitiated
    case recoveryCompleted
    case recoveryCancelled
    case recoverySessionExpired

    case recoveryKeyConsentAccepted
    case recoveryKeyConsentDeclined
    case recoveryKeyPresentationDismissed
}
