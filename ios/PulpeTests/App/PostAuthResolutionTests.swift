// swiftlint:disable file_length

import Foundation
@testable import Pulpe
import Testing

@MainActor
// swiftlint:disable:next type_body_length
struct PostAuthResolutionRouterTests {
    private let user = UserInfo(id: "user-1", email: "test@pulpe.app", firstName: "Max")

    @Test("post-auth diagnostics never serialize associated user state")
    func postAuthDiagnosticOutcomes_areStableLabels() {
        #expect(PostAuthDestination.needsPinSetup.diagnosticOutcome == "needs_pin_setup")
        #expect(PostAuthDestination.needsPinEntry(needsRecoveryKeyConsent: true).diagnosticOutcome == "needs_pin_entry")
        #expect(PostAuthDestination.authenticated(needsRecoveryKeyConsent: true).diagnosticOutcome == "authenticated")
        #expect(
            PostAuthDestination.unauthenticatedSessionExpired.diagnosticOutcome
                == "unauthenticated_session_expired"
        )
        #expect(PostAuthDestination.vaultCheckFailed.diagnosticOutcome == "vault_check_failed")
    }

    private func makeBiometricPreferenceStore(initial: Bool) -> BiometricPreferenceStore {
        BiometricPreferenceStore(
            keychain: StubBiometricPreferenceKeychain(initial: initial),
            defaults: StubBiometricPreferenceDefaults(initial: false)
        )
    }

    private func waitForBiometricClientKeyStore(
        _ spy: BiometricClientKeyStoreSpy,
        expectedCalls: Int
    ) async {
        for _ in 0..<30 {
            if await spy.callCount() >= expectedCalls {
                return
            }
            try? await Task.sleep(for: .milliseconds(10))
        }
    }

    @Test("existing user routes to PIN entry")
    func existingUser_routesToPinEntry() async {
        let realResolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .success(VaultStatusResponse(
                    pinCodeConfigured: true,
                    recoveryKeyConfigured: true,
                    vaultCodeConfigured: true
                ))
            ]),
            sessionRefresher: StubSessionRefresher(result: false),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )
        let destination = await realResolver.resolve()
        #expect(destination == .needsPinEntry(needsRecoveryKeyConsent: false))

        let resolver = StubPostAuthResolver(destination: destination)
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))

        await sut.resolvePostAuth(user: user)

        #expect(sut.authState == .needsPinEntry)
        #expect(sut.recoveryFlowState == .idle)
    }

    @Test("new or incomplete user routes to PIN setup")
    func newOrIncompleteUser_routesToPinSetup() async {
        let realResolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .success(VaultStatusResponse(
                    pinCodeConfigured: false,
                    recoveryKeyConfigured: false,
                    vaultCodeConfigured: false
                ))
            ]),
            sessionRefresher: StubSessionRefresher(result: false),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )
        let destination = await realResolver.resolve()
        #expect(destination == .needsPinSetup)

        let resolver = StubPostAuthResolver(destination: destination)
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))
        sut.pendingOnboardingData = BudgetTemplateCreateFromOnboarding()

        await sut.resolvePostAuth(user: user)

        #expect(sut.authState == .needsPinSetup)
    }

    @Test("inconsistent legacy user requires PIN entry and recovery consent")
    func inconsistentUser_requiresConsentAfterPinEntry() async {
        let realResolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .success(VaultStatusResponse(
                    pinCodeConfigured: true,
                    recoveryKeyConfigured: false,
                    vaultCodeConfigured: false
                ))
            ]),
            sessionRefresher: StubSessionRefresher(result: false),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )
        let destination = await realResolver.resolve()
        #expect(destination == .needsPinEntry(needsRecoveryKeyConsent: true))

        let resolver = StubPostAuthResolver(destination: destination)
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))

        await sut.resolvePostAuth(user: user)

        #expect(sut.authState == .needsPinEntry)
        // After resolvePostAuth with recovery consent needed, the state is pending (consentPrompt shows after PIN entry)
        #expect(sut.recoveryFlowState == .idle, "Recovery consent is pending but not yet active before PIN entry")
    }

    @Test("inconsistent legacy user with cached key still requires PIN entry first")
    func inconsistentUser_withCachedKeyStillRequiresPinEntry() async {
        let resolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .success(
                    VaultStatusResponse(
                        pinCodeConfigured: true,
                        recoveryKeyConfigured: false,
                        vaultCodeConfigured: false
                    )
                )
            ]),
            sessionRefresher: StubSessionRefresher(result: false),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: "cached-client-key")
        )

        let destination = await resolver.resolve()

        #expect(destination == .needsPinEntry(needsRecoveryKeyConsent: true))
    }

    @Test("recovery-only legacy status still requires PIN entry, even with cached key")
    func recoveryOnlyStatus_withCachedKey_requiresPinEntry() async {
        let resolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .success(VaultStatusResponse(
                    pinCodeConfigured: false,
                    recoveryKeyConfigured: true,
                    vaultCodeConfigured: false
                ))
            ]),
            sessionRefresher: StubSessionRefresher(result: false),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: "cached-client-key")
        )

        let destination = await resolver.resolve()

        #expect(destination == .needsPinEntry(needsRecoveryKeyConsent: false))
    }

    @Test("anti-flash: auth state stays loading while post-auth resolution is pending")
    func staysLoadingDuringPendingResolution() async {
        let resolver = DeferredPostAuthResolver()
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))

        let task = Task {
            await sut.resolvePostAuth(user: user)
        }

        try? await Task.sleep(for: .milliseconds(30))
        #expect(sut.authState == .loading)

        await resolver.resume(with: .needsPinEntry(needsRecoveryKeyConsent: false))
        await task.value

        #expect(sut.authState == .needsPinEntry)
    }

    @Test("existing user with Face ID enabled does not auto-trigger enrollment")
    func existingUserWithBiometricEnabled_doesNotAutoTriggerEnrollment() async {
        let resolver = StubPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: false))
        let authSpy = BiometricAuthenticateSpy()
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: true),
            biometricCapability: { true },
            biometricAuthenticate: {
                await authSpy.recordCall()
            }
        ))

        await sut.bootstrap()
        await sut.resolvePostAuth(user: user)

        #expect(sut.authState == .authenticated)
        #expect(await authSpy.callCount() == 0)
    }

    @Test("post-auth PIN entry disables biometric auto unlock, even when preference exists")
    func postAuthPinEntry_disablesBiometricAutoUnlock() async {
        let resolver = StubPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false))
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: true),
            biometricCapability: { true }
        ))

        await sut.bootstrap()
        sut.hasReturningUser = true
        await sut.resolvePostAuth(user: user)

        #expect(sut.authState == .needsPinEntry)
    }

    @Test("existing user without Face ID preference does not auto-trigger enrollment from direct authenticated route")
    func existingUserWithoutBiometricPreference_directAuthenticatedRouteDoesNotAutoTrigger() async {
        let resolver = StubPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: false))
        let authSpy = BiometricAuthenticateSpy()
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: false),
            biometricCapability: { true },
            biometricAuthenticate: {
                await authSpy.recordCall()
            }
        ))

        await sut.bootstrap()
        await sut.resolvePostAuth(user: user)

        #expect(sut.authState == .authenticated)
        #expect(await authSpy.callCount() == 0)
    }

    @Test("biometric enrollment acceptance triggers one OS prompt")
    func biometricEnrollment_acceptanceTriggersSingleOSPrompt() async {
        let resolver = StubPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: false))
        let authSpy = BiometricAuthenticateSpy()
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: false),
            biometricCapability: { true },
            biometricAuthenticate: {
                await authSpy.recordCall()
            }
        ))

        await sut.bootstrap()
        await sut.resolvePostAuth(user: user)

        _ = await sut.enableBiometric()

        #expect(await authSpy.callCount() == 1)
    }

    @Test("PIN success auto-triggers biometric enrollment once without custom enrollment prompt")
    func pinSuccess_autoTriggersBiometricEnrollmentOnce() async {
        let resolver = StubPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false))
        let authSpy = BiometricAuthenticateSpy()
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: false),
            biometricCapability: { true },
            biometricAuthenticate: {
                await authSpy.recordCall()
            }
        ))

        await sut.bootstrap()
        sut.hasReturningUser = true
        await sut.resolvePostAuth(user: user)
        #expect(sut.authState == .needsPinEntry)

        await sut.completePinEntry()

        #expect(sut.authState == .authenticated)
        #expect(await authSpy.callCount() == 1)
    }

    @Test("automatic biometric enrollment denial retries on next PIN auth session")
    func automaticBiometricEnrollment_denied_retriesOnNextPinAuthSession() async {
        struct DenialError: Error {}

        let resolver = StubPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false))
        let authSpy = BiometricAuthenticateSpy()
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: false),
            biometricCapability: { true },
            biometricAuthenticate: {
                await authSpy.recordCall()
                throw DenialError()
            }
        ))

        await sut.bootstrap()
        sut.hasReturningUser = true

        await sut.resolvePostAuth(user: user)
        await sut.completePinEntry()
        #expect(sut.authState == .authenticated)

        await sut.logout(source: .system)
        #expect(sut.authState == .unauthenticated)

        sut.hasReturningUser = true
        await sut.resolvePostAuth(user: user)
        await sut.completePinEntry()

        #expect(sut.authState == .authenticated)
        #expect(await authSpy.callCount() == 2, "Per-transition policy resets on new session, allowing retry")
    }

    @Test("automatic biometric denial still allows manual activation from account")
    func automaticBiometricEnrollment_denied_manualActivationStillPrompts() async {
        struct DenialError: Error {}

        let resolver = StubPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false))
        let authSpy = BiometricAuthenticateSpy()
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: false),
            biometricCapability: { true },
            biometricAuthenticate: {
                await authSpy.recordCall()
                throw DenialError()
            }
        ))

        await sut.bootstrap()
        sut.hasReturningUser = true
        await sut.resolvePostAuth(user: user)
        await sut.completePinEntry()

        #expect(await authSpy.callCount() == 1, "Automatic enrollment should attempt once and fail")

        _ = await sut.enableBiometric()

        #expect(await authSpy.callCount() == 2, "Manual enrollment must still be allowed after auto denial")
    }

    @Test("PIN success without biometric capability skips automatic enrollment")
    func pinSuccess_withoutBiometricCapability_skipsAutomaticEnrollment() async {
        let resolver = StubPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false))
        let authSpy = BiometricAuthenticateSpy()
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: false),
            biometricCapability: { false },
            biometricAuthenticate: {
                await authSpy.recordCall()
            }
        ))

        await sut.bootstrap()
        sut.hasReturningUser = true
        await sut.resolvePostAuth(user: user)
        await sut.completePinEntry()

        #expect(sut.authState == .authenticated)
        #expect(await authSpy.callCount() == 0)
    }

    @Test("existing biometric preference restores the protected client key after PIN entry")
    func biometricPreferenceEnabled_restoresClientKeyAfterPinEntry() async {
        let resolver = StubPostAuthResolver(destination: .needsPinEntry(needsRecoveryKeyConsent: false))
        let keyStoreSpy = BiometricClientKeyStoreSpy()
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: true),
            storeBiometricKey: {
                await keyStoreSpy.recordCallAndReturnTrue()
            }
        ))

        await sut.bootstrap()
        sut.hasReturningUser = true
        await sut.resolvePostAuth(user: user)
        #expect(sut.authState == .needsPinEntry)

        await sut.completePinEntry()
        #expect(sut.authState == .authenticated)

        await waitForBiometricClientKeyStore(keyStoreSpy, expectedCalls: 1)
        #expect(await keyStoreSpy.callCount() == 1)
    }

    @Test("inconsistent authenticated path prioritizes recovery consent over biometric enrollment")
    func inconsistentAuthenticated_prioritizesRecoveryConsentPrompt() async {
        let resolver = StubPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: true))
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: false),
            biometricCapability: { true }
        ))

        await sut.bootstrap()
        await sut.resolvePostAuth(user: user)

        #expect(sut.authState == .authenticated)
        #expect(sut.recoveryFlowState == .consentPrompt)
    }

    @Test("recovery key consent completion triggers automatic biometric enrollment once")
    func recoveryKeyConsentCompletion_triggersAutomaticBiometricEnrollment() async {
        let resolver = StubPostAuthResolver(destination: .authenticated(needsRecoveryKeyConsent: true))
        let authSpy = BiometricAuthenticateSpy()
        let sut = AppState(dependencies: .init(
            postAuthResolver: resolver,
            biometricPreferenceStore: makeBiometricPreferenceStore(initial: false),
            biometricCapability: { true },
            biometricAuthenticate: {
                await authSpy.recordCall()
            }
        ))

        await sut.bootstrap()
        await sut.resolvePostAuth(user: user)

        #expect(sut.authState == .authenticated)
        #expect(sut.recoveryFlowState == .consentPrompt)
        #expect(await authSpy.callCount() == 0, "No biometric prompt while recovery consent modal is visible")

        await sut.declineRecoveryKeyRepairConsent()

        #expect(sut.recoveryFlowState == .idle)
        #expect(
            await authSpy.callCount() == 1,
            "Biometric prompt should run once after recovery consent flow completes"
        )
    }

    @Test("checkAuthState waits for biometric preference hydration before decision")
    func checkAuthState_waitsForBiometricPreferenceHydration() async {
        let delayedKeychain = DelayedBiometricPreferenceKeychain(
            initial: true,
            delayMilliseconds: 80
        )
        let sut = AppState(dependencies: .init(
            biometricPreferenceStore: BiometricPreferenceStore(
                keychain: delayedKeychain,
                defaults: StubBiometricPreferenceDefaults(initial: false)
            )
        ))

        await sut.checkAuthState()

        #expect(sut.biometricEnabled == true)
    }

    // MARK: - completeOnboarding Routing

    private let onboardingData = BudgetTemplateCreateFromOnboarding()

    @Test("reused email with existing vault routes to PIN entry, not PIN setup")
    func reusedEmail_withExistingVault_routesToPinEntry() async {
        // Given: vault has key_check (pinCodeConfigured = true) — reused email scenario
        let resolver = StubPostAuthResolver(
            destination: .needsPinEntry(needsRecoveryKeyConsent: false)
        )
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))

        // When: completing onboarding
        await sut.completeOnboarding(user: user, onboardingData: onboardingData, signupMethod: "email")

        // Then: routes to PIN entry (not PIN setup)
        #expect(sut.authState == .needsPinEntry)
        #expect(sut.hasReturningUser == true)
        #expect(sut.pendingOnboardingData != nil)
    }

    @Test("fresh account routes to PIN setup")
    func freshAccount_routesToPinSetup() async {
        // Given: vault is empty (new user, no key_check)
        let resolver = StubPostAuthResolver(destination: .needsPinSetup)
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))

        // When: completing onboarding
        await sut.completeOnboarding(user: user, onboardingData: onboardingData, signupMethod: "email")

        // Then: routes to PIN setup
        #expect(sut.authState == .needsPinSetup)
        #expect(sut.hasReturningUser == true)
    }

    @Test("vault check failure during onboarding shows error")
    func vaultCheckFailure_showsPostAuthError() async {
        // Given: vault-status check fails (network/server error)
        let resolver = StubPostAuthResolver(destination: .vaultCheckFailed)
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))

        // When: completing onboarding
        await sut.completeOnboarding(user: user, onboardingData: onboardingData, signupMethod: "email")

        // Then: shows error alert instead of routing to wrong screen
        #expect(sut.showPostAuthError == true)
        #expect(sut.authState == .loading)
    }

    @Test("session expired during onboarding shows error")
    func sessionExpired_showsPostAuthError() async {
        // Given: session is expired (401 + refresh failed)
        let resolver = StubPostAuthResolver(destination: .unauthenticatedSessionExpired)
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))

        // When: completing onboarding
        await sut.completeOnboarding(user: user, onboardingData: onboardingData, signupMethod: "email")

        // Then: shows error alert (session expired right after signup = can't proceed)
        #expect(sut.showPostAuthError == true)
        #expect(sut.authState == .loading)
    }

    @Test("vault check failure during login routes to PIN entry")
    func vaultCheckFailure_loginRoutesToPinEntry() async {
        // Given: vault check fails during login (network error)
        let resolver = StubPostAuthResolver(destination: .vaultCheckFailed)
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))

        // When: resolving post-auth for existing user
        await sut.resolvePostAuth(user: user)

        // Then: safe fallback to PIN entry for existing users
        #expect(sut.authState == .needsPinEntry)
        #expect(sut.showPostAuthError == false)
    }

    @Test("retry after vault check failure succeeds")
    func retryAfterVaultCheckFailure_succeeds() async {
        // Given: first resolve fails, second succeeds
        let sequentialResolver = SequentialPostAuthResolver(destinations: [
            .vaultCheckFailed,
            .needsPinSetup
        ])
        let sut = AppState(dependencies: .init(postAuthResolver: sequentialResolver))

        // When: onboarding fails
        await sut.completeOnboarding(user: user, onboardingData: onboardingData, signupMethod: "email")
        #expect(sut.showPostAuthError == true)

        // When: user taps retry
        await sut.retryOnboardingPostAuth()

        // Then: succeeds and routes to PIN setup
        #expect(sut.showPostAuthError == false)
        #expect(sut.authState == .needsPinSetup)
    }

    @Test("authenticated destination during onboarding routes to PIN entry")
    func authenticatedDestination_routesToPinEntry() async {
        // Given: vault is fully configured with cached key (unlikely but defensive)
        let resolver = StubPostAuthResolver(
            destination: .authenticated(needsRecoveryKeyConsent: false)
        )
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))

        // When: completing onboarding
        await sut.completeOnboarding(user: user, onboardingData: onboardingData, signupMethod: "email")

        // Then: routes to PIN entry to verify existing PIN (not directly authenticated)
        #expect(sut.authState == .needsPinEntry)
    }

    @Test("auth state is loading during vault status check")
    func authState_isLoadingDuringVaultCheck() async {
        // Given: deferred resolver
        let resolver = DeferredPostAuthResolver()
        let sut = AppState(dependencies: .init(postAuthResolver: resolver))

        // When: starting onboarding completion
        let task = Task {
            await sut.completeOnboarding(user: user, onboardingData: onboardingData, signupMethod: "email")
        }

        try? await Task.sleep(for: .milliseconds(30))

        // Then: auth state is loading while checking vault
        #expect(sut.authState == .loading)

        await resolver.resume(with: .needsPinSetup)
        await task.value
        #expect(sut.authState == .needsPinSetup)
    }

    // MARK: - Vault Error Handling

    @Test("expired token during vault check refreshes once then succeeds")
    func vaultUnauthorized_refreshRetrySuccess() async {
        let resolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .failure(.unauthorized),
                .success(
                    VaultStatusResponse(
                        pinCodeConfigured: true,
                        recoveryKeyConfigured: true,
                        vaultCodeConfigured: true
                    )
                )
            ]),
            sessionRefresher: StubSessionRefresher(result: true),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )

        let destination = await resolver.resolve()

        #expect(destination == .needsPinEntry(needsRecoveryKeyConsent: false))
    }

    @Test("expired token during vault check returns session expired when retry fails")
    func vaultUnauthorized_refreshRetryFails() async {
        let resolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .failure(.unauthorized)
            ]),
            sessionRefresher: StubSessionRefresher(result: false),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )

        let destination = await resolver.resolve()

        #expect(destination == .unauthenticatedSessionExpired)
    }

    @Test("transient refresh failure during vault check does not expire the session")
    func vaultUnauthorized_refreshThrows_returnsVaultCheckFailed() async {
        let resolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .failure(.unauthorized)
            ]),
            sessionRefresher: StubSessionRefresher.transientFailure,
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )

        let destination = await resolver.resolve()

        #expect(destination == .vaultCheckFailed)
    }

    @Test("network error on vault-status returns vaultCheckFailed")
    func vaultNetworkError_returnsVaultCheckFailed() async {
        let resolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .failure(.networkError(URLError(.notConnectedToInternet)))
            ]),
            sessionRefresher: StubSessionRefresher(result: false),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )

        let destination = await resolver.resolve()

        #expect(destination == .vaultCheckFailed)
    }

    @Test("unexpected server error on vault-status returns vaultCheckFailed")
    func vaultUnexpectedError_returnsVaultCheckFailed() async {
        let resolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .failure(.serverError(message: "Internal Server Error"))
            ]),
            sessionRefresher: StubSessionRefresher(result: false),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )

        let destination = await resolver.resolve()

        #expect(destination == .vaultCheckFailed)
    }

    @Test("401 after successful refresh keeps the session and returns vaultCheckFailed")
    func vaultRetryUnauthorized_returnsVaultCheckFailed() async {
        let resolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [
                .failure(.unauthorized),
                .failure(.unauthorized)
            ]),
            sessionRefresher: StubSessionRefresher(result: true),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )

        let destination = await resolver.resolve()

        #expect(destination == .vaultCheckFailed)
    }

    @Test("non-APIError on vault-status returns vaultCheckFailed")
    func vaultNonAPIError_returnsVaultCheckFailed() async {
        let resolver = PostAuthResolver(
            vaultStatusProvider: ThrowingVaultStatusProvider(error: NSError(domain: "decoding", code: -1)),
            sessionRefresher: StubSessionRefresher(result: false),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )

        let destination = await resolver.resolve()

        #expect(destination == .vaultCheckFailed)
    }

    @Test("forbidden error on vault-status returns vaultCheckFailed")
    func vaultForbiddenError_returnsVaultCheckFailed() async {
        let resolver = PostAuthResolver(
            vaultStatusProvider: StubVaultStatusProvider(results: [.failure(.forbidden)]),
            sessionRefresher: StubSessionRefresher(result: false),
            clientKeyResolver: StubClientKeyResolver(resolvedKey: nil)
        )

        let destination = await resolver.resolve()

        #expect(destination == .vaultCheckFailed)
    }
}

// MARK: - Stubs

private struct StubPostAuthResolver: PostAuthResolving {
    let destination: PostAuthDestination

    func resolve() async -> PostAuthDestination {
        destination
    }
}

private actor SequentialPostAuthResolver: PostAuthResolving {
    private var destinations: [PostAuthDestination]
    private var index = 0

    init(destinations: [PostAuthDestination]) {
        self.destinations = destinations
    }

    func resolve() async -> PostAuthDestination {
        let result = destinations[min(index, destinations.count - 1)]
        index += 1
        return result
    }
}

private actor DeferredPostAuthResolver: PostAuthResolving {
    private var continuation: CheckedContinuation<PostAuthDestination, Never>?
    /// On a slow machine the test answers before it is asked: kept, or `resolve()` would wait forever.
    private var earlyAnswer: PostAuthDestination?

    func resolve() async -> PostAuthDestination {
        if let earlyAnswer { return earlyAnswer }
        return await withCheckedContinuation { continuation in
            self.continuation = continuation
        }
    }

    func resume(with destination: PostAuthDestination) {
        guard let continuation else {
            earlyAnswer = destination
            return
        }
        continuation.resume(returning: destination)
        self.continuation = nil
    }
}

private actor StubVaultStatusProvider: VaultStatusProviding {
    private var queue: [Result<VaultStatusResponse, APIError>]

    init(results: [Result<VaultStatusResponse, APIError>]) {
        self.queue = results
    }

    func getVaultStatus() async throws -> VaultStatusResponse {
        let next = queue.isEmpty ? .failure(.unknown(statusCode: -1)) : queue.removeFirst()
        switch next {
        case .success(let value):
            return value
        case .failure(let error):
            throw error
        }
    }
}

private struct StubSessionRefresher: SessionRefreshing {
    private let result: Bool?

    static let transientFailure = StubSessionRefresher(result: nil)

    init(result: Bool) {
        self.result = result
    }

    private init(result: Bool?) {
        self.result = result
    }

    func refreshSessionForVaultCheck() async throws -> Bool {
        guard let result else {
            throw URLError(.cannotConnectToHost)
        }
        return result
    }
}

private struct StubClientKeyResolver: ClientKeyResolving {
    let resolvedKey: String?

    func resolveClientKey() async -> String? {
        resolvedKey
    }
}

private actor BiometricAuthenticateSpy {
    private var calls = 0

    func recordCall() {
        calls += 1
    }

    func callCount() -> Int {
        calls
    }
}

private actor BiometricClientKeyStoreSpy {
    private var calls = 0

    func recordCallAndReturnTrue() -> Bool {
        calls += 1
        return true
    }

    func callCount() -> Int {
        calls
    }
}

private final actor StubBiometricPreferenceKeychain: BiometricPreferenceKeychainStoring {
    private var value: Bool?

    init(initial: Bool?) {
        value = initial
    }

    func getBiometricEnabledPreference() async -> Bool? {
        value
    }

    func saveBiometricEnabledPreference(_ enabled: Bool) async {
        value = enabled
    }
}

private final actor StubBiometricPreferenceDefaults: BiometricPreferenceDefaultsStoring {
    private var value: Bool

    init(initial: Bool) {
        value = initial
    }

    func getLegacyBiometricEnabled() async -> Bool {
        value
    }

    func removeLegacyBiometricEnabled() async {
        value = false
    }
}

private final actor DelayedBiometricPreferenceKeychain: BiometricPreferenceKeychainStoring {
    private var value: Bool?
    private let delayMilliseconds: UInt64

    init(initial: Bool?, delayMilliseconds: UInt64) {
        self.value = initial
        self.delayMilliseconds = delayMilliseconds
    }

    func getBiometricEnabledPreference() async -> Bool? {
        try? await Task.sleep(nanoseconds: delayMilliseconds * 1_000_000)
        return value
    }

    func saveBiometricEnabledPreference(_ enabled: Bool) async {
        value = enabled
    }
}

private struct ThrowingVaultStatusProvider: VaultStatusProviding {
    let error: Error

    func getVaultStatus() async throws -> VaultStatusResponse {
        throw error
    }
}
