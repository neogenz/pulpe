import Foundation
@testable import Pulpe
import Testing

/// The screen derived from the state (`AppState.currentRoute`) and the events that change it.
@Suite(.serialized)
@MainActor
struct AppStateFlowBridgeTests {
    private let testUser = UserInfo(id: "bridge-user", email: "bridge@pulpe.app", firstName: "Bridge")

    // MARK: - currentRoute Derivation Tests

    @Test func currentRoute_loading_returnsLoading() {
        let sut = AppState()
        sut.authState = .loading

        #expect(sut.currentRoute == .loading)
    }

    @Test func currentRoute_maintenance_returnsMaintenance() {
        let sut = AppState()
        sut.isInMaintenance = true

        #expect(sut.currentRoute == .maintenance)
    }

    @Test func currentRoute_maintenanceAndNetworkUnavailable_maintenanceWins() {
        let sut = AppState()
        sut.isInMaintenance = true
        sut.isNetworkUnavailable = true

        #expect(sut.currentRoute == .maintenance)
    }

    @Test func currentRoute_networkUnavailable_returnsNetworkError() {
        let sut = AppState()
        sut.isNetworkUnavailable = true

        #expect(sut.currentRoute == .networkError)
    }

    @Test func currentRoute_unauthenticated_returnsLogin() {
        let sut = AppState()
        sut.authState = .unauthenticated

        #expect(sut.currentRoute == .login)
    }

    @Test func currentRoute_needsPinSetup_returnsPinSetup() {
        let sut = AppState()
        sut.authState = .needsPinSetup

        #expect(sut.currentRoute == .pinSetup)
    }

    @Test(arguments: [AppState.AuthStatus.needsPinSetup, .authenticated])
    func currentRoute_recoveryKeyStepPending_returnsThatStep(authState: AppState.AuthStatus) async {
        let sut = AppState(dependencies: .init(setupRecoveryKey: { "ABCD-EFGH" }))
        sut.authState = authState
        sut.recoveryFlowCoordinator.setConsentPrompt()

        #expect(sut.currentRoute == .recoveryKeyConsent)

        _ = await sut.recoveryFlowCoordinator.acceptConsent()

        #expect(sut.currentRoute == .recoveryKeyPresentation)
    }

    @Test func currentRoute_needsPinEntry_ignoresRecoveryKeyOverlays() {
        let sut = AppState()
        sut.authState = .needsPinEntry
        sut.biometricEnabled = false
        sut.recoveryFlowCoordinator.setConsentPrompt()

        #expect(sut.currentRoute == .pinEntry(canUseBiometric: false))
    }

    @Test func currentRoute_needsPinRecovery_returnsPinRecovery() {
        let sut = AppState()
        sut.authState = .needsPinRecovery

        #expect(sut.currentRoute == .pinRecovery)
    }

    @Test func currentRoute_needsPinEntry_biometricEnabled_returnsPinEntryWithBiometric() {
        let sut = AppState()
        sut.authState = .needsPinEntry
        sut.biometricEnabled = true

        #expect(sut.currentRoute == .pinEntry(canUseBiometric: true))
    }

    @Test func currentRoute_needsPinEntry_biometricDisabled_returnsPinEntryWithoutBiometric() {
        let sut = AppState()
        sut.authState = .needsPinEntry
        sut.biometricEnabled = false

        #expect(sut.currentRoute == .pinEntry(canUseBiometric: false))
    }

    @Test func currentRoute_authenticated_returnsMain() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: false))
        ))
        await sut.resolvePostAuth(user: testUser)

        #expect(sut.currentRoute == .main)
    }

    // MARK: - Event Dispatch Tests

    @Test func send_logoutRequested_transitionsToUnauthenticated() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: false)),
            // Deterministic sign-out. The real AuthService.logout performs a network
            // round-trip; under CI (no server) it fails with -1004 at a variable
            // latency, and the local `.unauthenticated` reset is sequenced *after*
            // that await (logout → runSignOutOrSurfaceFailure → resetSession). A real
            // call therefore makes the transition arrive nondeterministically. This
            // test asserts the local logout state machine, not the server round-trip.
            performSignOut: { _ in }
        ))
        await sut.resolvePostAuth(user: testUser)
        #expect(sut.authState == .authenticated)

        sut.send(.logoutRequested)

        await waitForCondition("logout must complete") {
            sut.authState == .unauthenticated
        }
    }

    @Test func send_sessionExpired_transitionsToUnauthenticated() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: false))
        ))
        await sut.resolvePostAuth(user: testUser)
        #expect(sut.authState == .authenticated)

        sut.send(.sessionExpired)

        await waitForCondition(timeout: .milliseconds(500), "session expiry must complete") {
            sut.authState == .unauthenticated
        }
    }

    @Test func send_pinEntrySucceeded_transitionsToAuthenticated() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false))
        ))
        await sut.resolvePostAuth(user: testUser)
        #expect(sut.authState == .needsPinEntry)

        sut.send(.pinEntrySucceeded)

        await waitForCondition(timeout: .milliseconds(500), "pin entry must complete") {
            sut.authState == .authenticated
        }
    }

    @Test func send_recoveryInitiated_transitionsToRecovering() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false))
        ))
        await sut.resolvePostAuth(user: testUser)
        #expect(sut.authState == .needsPinEntry)

        sut.send(.recoveryInitiated)

        #expect(sut.authState == .needsPinRecovery)
    }

    @Test func send_recoveryCancelled_transitionsToPinEntry() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false))
        ))
        await sut.resolvePostAuth(user: testUser)
        sut.send(.recoveryInitiated)
        #expect(sut.authState == .needsPinRecovery)

        sut.send(.recoveryCancelled)

        #expect(sut.authState == .needsPinEntry)
    }

    // MARK: - Concurrent Event Tests

    @Test func concurrentEvents_logoutDuringRecovery_endsUnauthenticated() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false)),
            // Deterministic sign-out (see send_logoutRequested): no real network
            // logout, so the local reset isn't gated by a variable CI round-trip.
            performSignOut: { _ in }
        ))
        await sut.resolvePostAuth(user: testUser)
        sut.send(.recoveryInitiated)
        #expect(sut.authState == .needsPinRecovery)

        // Fire logout during recovery
        sut.send(.logoutRequested)

        await waitForCondition("logout must complete") {
            sut.authState == .unauthenticated
        }
        #expect(sut.currentUser == nil)
    }

    @Test func concurrentEvents_sessionExpiredDuringPinSetup_endsUnauthenticated() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .needsPinSetup)
        ))
        sut.pendingOnboardingData = BudgetTemplateCreateFromOnboarding()
        await sut.resolvePostAuth(user: testUser)
        #expect(sut.authState == .needsPinSetup)

        // Session expires during PIN setup
        sut.send(.sessionExpired)

        await waitForCondition("session expiry must complete") {
            sut.authState == .unauthenticated
        }
    }

    // MARK: - Invalid Transition Tests (No-op)

    @Test func send_pinEntrySucceeded_whenUnauthenticated_isNoop() async {
        let sut = AppState()
        sut.authState = .unauthenticated

        sut.send(.pinEntrySucceeded)

        // Allow any async processing
        try? await Task.sleep(for: .milliseconds(100))

        // Should remain unauthenticated (no user to authenticate)
        #expect(sut.authState == .unauthenticated)
    }

    @Test func send_recoveryInitiated_whenAuthenticated_transitionsToRecovery() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: false))
        ))
        await sut.resolvePostAuth(user: testUser)
        #expect(sut.authState == .authenticated)

        // Recovery can be initiated from authenticated state (forgot PIN scenario)
        sut.send(.recoveryInitiated)

        #expect(sut.authState == .needsPinRecovery)
    }

    // MARK: - State Consistency After Transitions

    @Test func stateConsistency_afterLogout_allUserDataCleared() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: false)),
            // Deterministic sign-out (see send_logoutRequested): no real network
            // logout, so the local reset isn't gated by a variable CI round-trip.
            performSignOut: { _ in }
        ))
        await sut.resolvePostAuth(user: testUser)
        #expect(sut.currentUser != nil)

        sut.send(.logoutRequested)

        await waitForCondition("logout must complete") {
            sut.authState == .unauthenticated
        }

        #expect(sut.currentUser == nil)
        #expect(sut.currentRoute == .login)
    }

    @Test func stateConsistency_afterSessionExpiry_userCleared() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: false))
        ))
        await sut.resolvePostAuth(user: testUser)

        sut.send(.sessionExpired)

        await waitForCondition(timeout: .milliseconds(500), "session expiry must complete") {
            sut.authState == .unauthenticated
        }

        #expect(sut.currentUser == nil)
    }
}
