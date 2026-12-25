import Foundation
@testable import Pulpe
import Security
import Testing

/// Tests for app reinstallation scenarios where Keychain persists but UserDefaults is cleared.
/// These tests ensure users are properly routed to LoginView (not onboarding) when their
/// session has expired after a reinstall.
/// Note: Tests run serially to avoid race conditions on shared AppState patterns.
@MainActor
@Suite(.serialized)
struct AppStateReinstallTests {
    @Test("Only a confirmed Keychain miss is classified as a missing marker")
    func lastUsedEmailReadResult_preservesKeychainTruth() {
        let emailData = Data("returning@pulpe.app".utf8)

        #expect(
            KeychainManager.lastUsedEmailReadResult(status: errSecSuccess, data: emailData)
                == .available("returning@pulpe.app")
        )
        #expect(
            KeychainManager.lastUsedEmailReadResult(status: errSecItemNotFound, data: nil)
                == .missing
        )
        #expect(
            KeychainManager.lastUsedEmailReadResult(status: errSecInteractionNotAllowed, data: nil)
                == .temporarilyUnavailable(errSecInteractionNotAllowed)
        )
        #expect(
            KeychainManager.lastUsedEmailReadResult(status: errSecSuccess, data: Data([0xFF]))
                == .failed(errSecDecode)
        )
        #expect(
            KeychainManager.lastUsedEmailReadResult(status: errSecNotAvailable, data: nil)
                == .failed(errSecNotAvailable)
        )
    }

    @Test("User with saved email routes to login not welcome")
    func returningUser_routesToLogin() async {
        let keychain = MockKeychainStore(lastUsedEmail: "test@pulpe.app")

        let appState = makeAppState(keychain: keychain)

        await appState.bootstrap()

        // Simulate: unauthenticated state (expired tokens, logout, etc.)
        // In this state, PulpeApp checks hasReturningUser to decide Login vs Welcome
        #expect(appState.hasReturningUser == true,
                "User with saved email should see LoginView, not OnboardingFlow")
    }

    @Test("New user without saved email routes to welcome")
    func newUser_routesToWelcome() async {
        let keychain = MockKeychainStore()

        let appState = makeAppState(keychain: keychain)

        // Wait for async initialization with polling - verify it stays false
        try? await Task.sleep(for: .milliseconds(200))

        #expect(appState.hasReturningUser == false,
                "New user should see OnboardingFlow")
    }

    @Test("Fresh install clears a stale marker and keeps the welcome route")
    func freshInstall_clearsStaleMarker() async {
        let keychain = MockKeychainStore(lastUsedEmail: "stale@pulpe.app")
        let appState = makeAppState(keychain: keychain, hasLaunchedBefore: false)

        await appState.bootstrap()

        #expect(!appState.hasReturningUser)
        #expect(await keychain.readLastUsedEmail() == .missing)
    }

    private func makeAppState(
        keychain: MockKeychainStore,
        hasLaunchedBefore: Bool = true
    ) -> AppState {
        var dependencies = AppStateDependencies.default
        dependencies.keychainManager = keychain
        dependencies.biometricPreferenceStore = .init()
        dependencies.flagsStore = MockAppAuthFlagsStore(hasLaunchedBefore: hasLaunchedBefore)
        return AppState(dependencies: dependencies)
    }
}
