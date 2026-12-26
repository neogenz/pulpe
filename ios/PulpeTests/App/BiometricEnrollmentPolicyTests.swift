import Foundation
@testable import Pulpe
import Testing

/// Who gets the automatic Face ID prompt after a PIN: everyone except a user who turned Face ID off.
@MainActor
@Suite(.serialized)
struct BiometricEnrollmentPolicyTests {
    @Test("The opt-out is saved, read back on the next launch, and cleared by a manual enable")
    func explicitOptOut_isPersisted() {
        let store = AppStateTestFactory.biometricOptOutStore()

        BiometricAutomaticEnrollmentPolicy(optOutStore: store).markUserExplicitlyDisabled()

        let nextLaunch = BiometricAutomaticEnrollmentPolicy(optOutStore: store)
        #expect(nextLaunch.userExplicitlyDisabled)

        nextLaunch.clearUserExplicitlyDisabled()

        #expect(BiometricAutomaticEnrollmentPolicy(optOutStore: store).userExplicitlyDisabled == false)
    }

    @Test("A PIN prompts Face ID only for a capable device, never opted out, with no modal open", arguments: [
        (optedOut: false, capable: true, modal: false, prompts: 1),
        (optedOut: true, capable: true, modal: false, prompts: 0),
        (optedOut: false, capable: false, modal: false, prompts: 0),
        (optedOut: false, capable: true, modal: true, prompts: 0)
    ])
    func automaticEnrollment_prompts(optedOut: Bool, capable: Bool, modal: Bool, prompts: Int) async {
        let calls = AtomicProperty<Int>(0)
        let sut = AppState(dependencies: .init(
            biometricPreferenceStore: AppStateTestFactory.biometricDisabledStore(),
            biometricCapability: { capable },
            biometricAuthenticate: { calls.increment() },
            biometricOptOutStore: AppStateTestFactory.biometricOptOutStore(optedOut: optedOut)
        ))
        if modal { sut.recoveryFlowCoordinator.setConsentPrompt() }

        await sut.enterAuthenticated(context: .pinEntry)

        #expect(calls.value == prompts)
    }
}
