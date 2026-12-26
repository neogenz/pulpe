import Foundation
@testable import Pulpe
import Testing

/// What maintenance and the recovery events sent through `AppState.send(_:)` do to the state.
/// Sign-out, session expiry and PIN entry are in `AppStateFlowBridgeTests`.
@Suite(.serialized)
@MainActor
struct AppFlowEventRoutingTests {
    private let testUser = UserInfo(id: "routing-user", email: "routing@pulpe.app", firstName: "Routing")

    // MARK: - Helpers

    /// Creates an AppState that is still loading.
    private func makeSUT() -> AppState {
        AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: false)),
            biometricPreferenceStore: AppStateTestFactory.biometricDisabledStore(),
            resolveBiometricKey: { nil }
        ))
    }

    /// Creates an AppState that is fully authenticated.
    private func makeAuthenticatedSUT() async -> AppState {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false)),
            biometricPreferenceStore: AppStateTestFactory.biometricDisabledStore(),
            resolveBiometricKey: { nil }
        ))
        await sut.resolvePostAuth(user: testUser)
        await sut.completePinEntry()
        return sut
    }

    /// Creates an AppState in locked (needsPinEntry) state.
    private func makeLockedSUT() async -> AppState {
        let sut = AppState(dependencies: .init(
            postAuthResolver: MockPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false)),
            biometricPreferenceStore: AppStateTestFactory.biometricDisabledStore(),
            resolveBiometricKey: { nil }
        ))
        await sut.resolvePostAuth(user: testUser)
        return sut
    }

    // MARK: - Maintenance (PUL-337)

    @Test(
        "Maintenance replaces every screen before the home",
        arguments: [AppState.AuthStatus.loading, .unauthenticated, .needsPinSetup, .needsPinEntry, .needsPinRecovery]
    )
    func maintenanceDetected_beforeTheHome_showsMaintenance(authState: AppState.AuthStatus) {
        let sut = makeSUT()
        sut.authState = authState

        sut.send(.maintenanceDetected)

        #expect(sut.currentRoute == .maintenance)
        #expect(sut.authState == .loading)
    }

    @Test("Maintenance mid-session never ejects the user from the home")
    func maintenanceDetected_onTheHome_changesNothing() async {
        let sut = await makeAuthenticatedSUT()

        sut.send(.maintenanceDetected)

        #expect(sut.currentRoute == .main)
        #expect(sut.authState == .authenticated)
    }

    @Test("Maintenance replaces the recovery key consent shown over the home")
    func maintenanceDetected_duringRecoveryConsent_showsMaintenance() {
        let sut = makeSUT()
        sut.authState = .authenticated
        sut.recoveryFlowCoordinator.setConsentPrompt()

        sut.send(.maintenanceDetected)

        #expect(sut.currentRoute == .maintenance)
    }

    @Test("Maintenance leaves the startup retry screen in place")
    func maintenanceDetected_onNetworkError_changesNothing() {
        let sut = makeSUT()
        sut.isNetworkUnavailable = true

        sut.send(.maintenanceDetected)

        #expect(sut.currentRoute == .networkError)
        #expect(sut.isInMaintenance == false)
    }

    // MARK: - Recovery

    @Test("send(.recoveryCompleted) from needsPinRecovery transitions to authenticated")
    func recoveryCompleted_fromRecovery_transitionsToAuthenticated() async {
        let sut = await makeLockedSUT()
        sut.send(.recoveryInitiated)
        #expect(sut.authState == .needsPinRecovery)

        sut.send(.recoveryCompleted)

        await waitForCondition("authState should become authenticated") {
            sut.authState == .authenticated
        }
    }

    @Test("send(.recoveryKeyPresentationDismissed) from authenticated stays authenticated")
    func recoveryKeyDismissed_fromAuthenticated_staysAuthenticated() async {
        let sut = await makeAuthenticatedSUT()
        #expect(sut.authState == .authenticated)

        sut.send(.recoveryKeyPresentationDismissed)

        // Allow async processing to complete
        try? await Task.sleep(for: .milliseconds(100))

        #expect(sut.authState == .authenticated)
    }

    @Test("send(.recoverySessionExpired) from needsPinRecovery transitions to unauthenticated")
    func recoverySessionExpired_fromRecovery_transitionsToUnauthenticated() async {
        let sut = await makeLockedSUT()
        sut.send(.recoveryInitiated)
        #expect(sut.authState == .needsPinRecovery)

        sut.send(.recoverySessionExpired)

        await waitForCondition("authState should become unauthenticated") {
            sut.authState == .unauthenticated
        }
    }
}
