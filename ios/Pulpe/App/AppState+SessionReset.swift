import OSLog
import Supabase
import SwiftUI

// MARK: - Session Lifecycle, Logout & Reset

extension AppState {
    // MARK: - Background & Foreground

    func handleEnterBackground() {
        authDebug("AUTH_BG", "entering background")
        sessionLifecycleCoordinator.handleEnterBackground()
    }

    func prepareForForeground() {
        authDebug("AUTH_FG_PREPARE", "authState=\(authState)")
        sessionLifecycleCoordinator.prepareForForeground(authState: authState)
    }

    /// A widget link can arrive before the foreground lock flips `authState`: while the grace
    /// period is exceeded or Face ID is restoring, the link waits so its sheet never opens over the PIN screen.
    var canOpenProtectedDeepLink: Bool {
        authState == .authenticated
            && !sessionLifecycleCoordinator.isRestoringSession
            && !sessionLifecycleCoordinator.isBackgroundLockRequired
    }

    func handleEnterForeground() async {
        defer { sessionLifecycleCoordinator.clearRestoringSession() }
        authDebug("AUTH_FG", "begin isRestoring=\(sessionLifecycleCoordinator.isRestoringSession)")

        if sessionLifecycleCoordinator.isRestoringSession {
            lastLockReason = .backgroundTimeout
        }

        // PUL-337: probe once, before unlocking. Under maintenance every route answers 503:
        // `validateKey` reads that as a stale key and wipes Face ID, and an unlocked user lands
        // on empty screens. Probing first also spares a pointless Face ID prompt.
        if sessionLifecycleCoordinator.backgroundLockApplies(authState: authState),
           await probeMaintenanceFailingOpen() {
            guard !Task.isCancelled else { return }
            // This resume never reaches `handleEnterForeground`, the only other consumer of the
            // background timestamp, so consume it here: a leftover date re-locks on the next
            // `.inactive` → `.active` bounce once maintenance lifts and the user has unlocked.
            sessionLifecycleCoordinator.clearBackgroundDate()
            // `.needsPinEntry` first: the reducer promotes maintenance from `.locked`, never
            // from `.authenticated`. No await separates the two, so the PIN screen never renders.
            authState = .needsPinEntry
            send(.maintenanceChecked(isInMaintenance: true))
            return
        }
        // A foreground bounce cancels this run and starts another (AppRuntimeCoordinator):
        // the abandoned run must not write state behind the live one.
        guard !Task.isCancelled else { return }

        let result = await sessionLifecycleCoordinator.handleEnterForeground(authState: authState)
        authDebug("AUTH_FG", "result=\(result)")

        switch result {
        case .noLockNeeded:
            break
        case .biometricUnlockSuccess:
            startBackgroundSessionRefresh()
            authDebug("AUTH_FG", "biometric unlock success, background refresh started")
        case .lockRequired, .staleKeyLockRequired:
            authDebug("AUTH_FG", "lock required, setting needsPinEntry")
            biometricAskedBeforePinEntry = biometric.isEnabled
            authState = .needsPinEntry
        }
    }

    /// Refreshes the Supabase session in background after a successful biometric unlock —
    /// the token may have expired during long background periods. Non-blocking: the user
    /// sees the app immediately, session refresh happens concurrently.
    private func startBackgroundSessionRefresh() {
        backgroundRefreshTask?.cancel()
        let validate = validateRegularSession
        backgroundRefreshTask = Task(name: "AppState.backgroundRefresh") { [weak self] in
            defer { Task { @MainActor [weak self] in self?.backgroundRefreshTask = nil } }
            do {
                let user = try await validate()
                if user == nil {
                    guard !Task.isCancelled else { return }
                    Logger.auth.warning(
                        "handleEnterForeground: session refresh returned nil (no active session)"
                    )
                    await self?.logout(
                        source: .system,
                        resetScope: .backgroundSessionMissing
                    )
                }
            } catch let error as URLError {
                // Keep the session: this URLError is either a transient connectivity blip on a
                // freshly-resumed radio (the session is still valid server-side — logging out
                // would server-revoke a live session and wipe Face ID, the PUL-265 root cause)
                // or a deliberate cancellation from a concurrent logout. Either way, do NOT log
                // out; the next successful network call / SDK auto-refresh refreshes the token.
                if error.code == .cancelled {
                    Logger.auth.debug("handleEnterForeground: background refresh cancelled")
                } else {
                    Logger.auth.warning(
                        "handleEnterForeground: refresh skipped, keeping session - \(error, privacy: .public)"
                    )
                }
            } catch {
                guard !Task.isCancelled else { return }
                Logger.auth.warning(
                    "handleEnterForeground: refresh deferred, keeping session - \(error)"
                )
            }
        }
    }

    func resetTips() {
        ProductTips.resetAllTips()
    }

    // MARK: - Stale Client Key

    func handleStaleClientKey() async {
        authDebug("AUTH_STALE_KEY", "triggered isLoggingOut=\(isLoggingOut) authState=\(authState)")
        guard !isLoggingOut, authState == .authenticated else { return }
        await clientKeyManager.clearAll()
        authState = .needsPinEntry
    }

    // MARK: - Session Expiry

    /// Called when APIClient detects an unrecoverable 401. AuthService.logout() was already
    /// called by APIClient — this method only resets local UI state.
    func handleSessionExpired() async {
        authDebug("AUTH_SESSION_EXPIRED", "triggered isLoggingOut=\(isLoggingOut) authState=\(authState)")
        // The pages still on screen at sign-out read once more, without a token: that 401 expires nothing.
        guard !isLoggingOut, authState != .unauthenticated else { return }
        await biometric.handleSessionExpired()
        await clientKeyManager.clearSession()
        resetSession(.sessionExpiry)
    }

    // MARK: - Logout

    func logout(
        source: LogoutSource = .userInitiated,
        scope: SignOutScope = .local,
        resetScope: SessionResetScope? = nil
    ) async {
        guard !isLoggingOut else { return }
        isLoggingOut = true
        defer { isLoggingOut = false }
        authDebug("AUTH_LOGOUT", "begin source=\(source) biometricEnabled=\(biometric.isEnabled)")

        AnalyticsService.shared.capture(
            .logoutCompleted,
            properties: ["source": source == .userInitiated ? "user_initiated" : "system"]
        )

        backgroundRefreshTask?.cancel()
        backgroundRefreshTask = nil

        clearManualBiometricRetryRequiredFlag()

        await runSignOutOrSurfaceFailure(scope: scope)
        if source == .userInitiated {
            await biometric.disable()
        } else {
            await biometric.handleSessionExpired()
        }

        await clientKeyManager.clearSession()
        authDebug("AUTH_LOGOUT", "session cleared, resetting")
        resetSession(
            resetScope ?? (source == .userInitiated ? .userLogout : .systemLogout)
        )
    }

    // MARK: - Startup Retry Escape

    /// Escape hatch from the startup retry screen (`NetworkUnavailableView`): abandon
    /// the session that keeps failing and return to the login screen. Without it, a
    /// permanent failure misclassified as retryable traps the user forever.
    func abandonStartupRetry() async {
        authDebug("AUTH_STARTUP_ESCAPE", "user abandoned startup retry")
        await logout(source: .system, resetScope: .startupRetryAbandoned)
        // `logout` leaves the transitional route flag untouched; clear it so the
        // route derivation stops short-circuiting to the network-error screen.
        isNetworkUnavailable = false
    }

    // MARK: - Password Reset

    /// Complete password recovery flow by clearing temporary auth/encryption state
    /// and returning the app to the regular login screen.
    func completePasswordResetFlow() async {
        authDebug("AUTH_PASSWORD_RESET", "complete")
        // Password reset invalidates the local Face ID enrollment.
        await runSignOutOrSurfaceFailure(scope: .global)
        await biometric.disable()
        await clientKeyManager.clearSession()
        resetSession(.passwordReset)
        toastManager.show(AppLocale.string("Mot de passe réinitialisé, reconnecte-toi"), type: .success)
    }

    /// Cancel password recovery flow by clearing temporary auth/encryption state
    /// and returning the app to the regular login screen without success feedback.
    func cancelPasswordResetFlow() async {
        authDebug("AUTH_PASSWORD_RESET", "cancel")
        // Cancel mid-recovery and invalidate the local Face ID enrollment.
        await runSignOutOrSurfaceFailure(scope: .global)
        await biometric.disable()
        await clientKeyManager.clearSession()
        resetSession(.passwordReset)
    }

    /// Run the sign-out side-effect; on throw, log + show a warning toast but continue
    /// the local cleanup. PUL-208: a `.global` revoke that fails leaves the access token
    /// valid server-side for up to ~1h. Surfacing the failure lets the user change their
    /// password again or pre-empt session theft. Local SDK storage is already cleared by
    /// supabase-swift before the HTTP call, so state reset MUST proceed regardless.
    ///
    /// `ToastManager` has no dedicated `.warning` variant — `.error` is the closest fit
    /// (inflammatory enough to draw attention; `.success` would mislead). The wording
    /// frames it as "local OK, server unreachable" rather than a hard failure.
    private func runSignOutOrSurfaceFailure(scope: SignOutScope) async {
        do {
            try await performSignOut(scope)
        } catch {
            Logger.auth.error("server sign-out failed: \(error, privacy: .public)")
            toastManager.show(
                AppLocale.string("""
                Déconnexion locale OK, mais serveur injoignable. \
                Si tu suspectes un vol de session, change ton mot de passe à nouveau dans 5 min.
                """),
                type: .error
            )
        }
    }

    // MARK: - Account Deletion

    func deleteAccount() async {
        do {
            _ = try await deleteAccountRequest()
        } catch {
            toastManager.show(AppLocale.string("La suppression du compte a échoué"), type: .error)
            return
        }
        await clearLocalSignupState(resetScope: .accountDeleted)
    }

    /// Discards an in-progress signup and returns the app to a clean welcome state
    /// without deleting the backend account.
    func abandonInProgressSignup() async {
        authDebug("AUTH_ABANDON", "begin")
        pendingOnboardingUser = nil
        await clearLocalSignupState(resetScope: .signupAbandoned)
        // Force `OnboardingFlow` to re-instantiate so its `@State` resets to
        // a fresh `OnboardingState` (reads the now-empty UserDefaults → welcome).
        onboardingSessionID = UUID()
        authDebug("AUTH_ABANDON", "complete")
    }

    /// Shared cleanup for both account deletion and in-progress signup abandon.
    /// Clears the returning-user footprint (keychain email, onboarding draft, flags)
    /// and logs out without preserving biometric session.
    private func clearLocalSignupState(resetScope: SessionResetScope) async {
        await keychainManager.clearLastUsedEmail()
        enrollmentPolicy.clearUserExplicitlyDisabled()
        hasReturningUser = false
        returningUserFlagLoaded = true
        onboardingPinConfiguredMidFlow = false
        OnboardingState.clearPersistedData()
        onboardingBootstrapper.clearPendingData()
        // Frontière d'identité : le prochain compte sur ce device ne doit ni
        // hériter des rappels de celui-ci, ni perdre son propre handoff
        // post-onboarding, ni son bilan de clôture, ni recevoir une notification déjà
        // programmée.
        ReminderPreferences().reset()
        PostOnboardingFlagsStore().reset()
        MonthRecapFlagsStore().reset()
        await NotificationScheduler.shared.cancelAllReminders()
        clearManualBiometricRetryRequiredFlag()
        await biometric.disable()
        // Account deletion / signup abandon → revoke JWT server-side so a
        // snapped access_token cannot be replayed within its ~1h expiry window.
        await logout(
            source: .system,
            scope: .global,
            resetScope: resetScope
        )
    }

    // MARK: - Session Reset

    enum SessionResetScope: String, CaseIterable {
        case userLogout = "user_logout"
        case systemLogout = "system_unspecified"
        case sessionExpiry = "api_session_expired"
        case recoverySessionExpiry = "recovery_session_expired"
        case passwordReset = "password_reset"
        case backgroundSessionMissing = "background_session_missing"
        case startupRetryAbandoned = "startup_retry_abandoned"
        case accountDeleted = "account_deleted"
        case signupAbandoned = "signup_abandoned"
        case sessionRefreshFailed = "session_refresh_failed"

        var diagnosticOutcome: String { rawValue }

        var isExpectedUserAction: Bool {
            switch self {
            case .userLogout, .passwordReset, .startupRetryAbandoned,
                 .accountDeleted, .signupAbandoned:
                true
            case .systemLogout, .sessionExpiry, .recoverySessionExpiry,
                 .backgroundSessionMissing, .sessionRefreshFailed:
                false
            }
        }

        var clearsUIState: Bool { true }

        var clearsNavigation: Bool {
            switch self {
            case .sessionExpiry, .recoverySessionExpiry: false
            default: true
            }
        }

        var clearsPostAuthError: Bool {
            switch self {
            case .sessionExpiry, .recoverySessionExpiry, .passwordReset: false
            default: true
            }
        }

        var errorMessage: String? {
            switch self {
            case .sessionExpiry, .recoverySessionExpiry, .backgroundSessionMissing:
                AppLocale.string("Ta session a expiré, reconnecte-toi")
            default: nil
            }
        }

        var setsManualBiometricRetry: Bool { self == .recoverySessionExpiry }
    }

    func resetSession(_ scope: SessionResetScope) {
        let diagnostic = AnalyticsService.makeAuthSessionDiagnosticSnapshot(
            source: "session_reset",
            outcome: scope.diagnosticOutcome,
            isExpectedUserAction: scope.isExpectedUserAction
        )
        AnalyticsService.shared.captureAuthSessionDiagnostic(diagnostic)
        authDebug(
            "AUTH_RESET_SESSION",
            "scope=\(scope) clearsNav=\(scope.clearsNavigation) clearsUI=\(scope.clearsUIState)"
        )
        currentUser = nil
        authState = .unauthenticated
        biometricError = scope.errorMessage
        // La prochaine session ne doit pas hériter du handoff post-onboarding
        // (multi-user même process : le flag est consommé par CurrentMonthView).
        justCompletedOnboarding = false

        // Reset feature stores atomically with session state
        sessionDataResetter?.resetStores()

        if scope.clearsUIState {
            recoveryFlowCoordinator.reset()
            enrollmentPolicy.resetForNewTransition()
        }
        if scope.clearsPostAuthError { showPostAuthError = false }
        if scope.clearsNavigation {
            currentMonthPath = NavigationPath()
            budgetPath = NavigationPath()
            budgetSelection = nil
            savingsGoalsPath = NavigationPath()
            netWorthPath = NavigationPath()
            templatePath = NavigationPath()
            selectedTab = .currentMonth
        }
        // Tout scope aboutit à `.unauthenticated` : le solde caché dans l'app
        // group vit HORS du périmètre PIN et ne doit survivre à aucune fin de
        // session — expiration comprise, pas seulement le logout explicite.
        // Les récaps du lundi figent les mêmes montants : la purge les annule aussi.
        widgetSyncing.purgeDataOutsidePin()
        if scope.setsManualBiometricRetry {
            setManualBiometricRetryRequiredFlag(true)
        }
        AnalyticsService.shared.reset()
    }

    // MARK: - Auth Flags Helpers

    func setManualBiometricRetryRequiredFlag(_ required: Bool) {
        flagsStore.setManualBiometricRetryRequired(required)
    }

    func clearManualBiometricRetryRequiredFlag() {
        flagsStore.clearManualBiometricRetryFlag()
    }
}
