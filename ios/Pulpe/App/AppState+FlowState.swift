// MARK: - Route & Events

extension AppState {
    var currentRoute: AppRoute {
        if isInMaintenance { return .maintenance }
        if isNetworkUnavailable { return .networkError }

        switch authState {
        case .loading:
            return .loading
        case .unauthenticated:
            return .login
        case .needsPinSetup:
            switch recoveryFlowState {
            case .consentPrompt: return .recoveryKeyConsent
            case .presentingKey: return .recoveryKeyPresentation
            case .idle, .generatingKey: return .pinSetup
            }
        case .needsPinEntry:
            // Keep PIN entry route even when recovery overlays are visible.
            // The consent alert/sheet are layered modifiers and should not remap
            // a returning user to the PIN setup route.
            return .pinEntry(canUseBiometric: biometricEnabled)
        case .needsPinRecovery:
            return .pinRecovery
        case .authenticated:
            if isRecoveryConsentVisible { return .recoveryKeyConsent }
            if isRecoveryKeySheetVisible { return .recoveryKeyPresentation }
            return .main
        }
    }

    /// The synchronous events apply at once; the others wait their turn in `eventQueue`, so a
    /// logout and a recovery sent together never run at the same time.
    func send(_ event: AppFlowEvent) {
        authDebug("AUTH_FLOW_SEND", "event=\(event) currentAuth=\(authState)")
        switch event {
        case .recoveryInitiated:
            startRecovery()
        case .recoveryCancelled:
            cancelRecovery()
        case .maintenanceDetected:
            enterMaintenance()
        default:
            eventQueue.enqueue(event)
        }
    }

    /// Maintenance outranks every authentication and unlock screen, but a 503 mid-session
    /// must not eject the user (PUL-337).
    private func enterMaintenance() {
        switch currentRoute {
        case .maintenance, .networkError, .main:
            return
        case .loading, .login, .pinSetup, .recoveryKeyConsent, .recoveryKeyPresentation, .pinEntry, .pinRecovery:
            isInMaintenance = true
            authState = .loading
        }
    }

    func handleAsyncEvent(_ event: AppFlowEvent) async {
        switch event {
        case .logoutRequested:
            await logout(source: .userInitiated)
        case .sessionExpired:
            await handleSessionExpired()
        case .pinEntrySucceeded, .biometricUnlockSucceeded:
            await completePinEntry()
        case .recoveryCompleted:
            await completeRecovery()
        case .recoverySessionExpired:
            await handleRecoverySessionExpired()
        case .recoveryKeyConsentAccepted:
            await acceptRecoveryKeyRepairConsent()
        case .recoveryKeyConsentDeclined:
            await declineRecoveryKeyRepairConsent()
        case .recoveryKeyPresentationDismissed:
            await completePostAuthRecoveryKeyPresentation()
        case .recoveryInitiated, .recoveryCancelled, .maintenanceDetected:
            break // Applied by `send`, never queued.
        }
    }
}
