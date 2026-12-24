import Foundation
@testable import Pulpe
import Testing

@Suite(.serialized)
struct StartupCoordinatorTests {
    private let testUser = UserInfo(id: "startup-user", email: "startup@pulpe.app", firstName: "Startup")

    // MARK: - Factory

    private func makeCoordinator(
        checkMaintenance: (@Sendable () async throws -> Bool)? = nil,
        validateRegularSession: (@Sendable () async throws -> UserInfo?)? = nil,
        resolvePostAuth: (@Sendable () async -> PostAuthDestination)? = nil,
        clearExpiredBiometricState: (@Sendable () async -> Void)? = nil,
        timeout: Duration = StartupCoordinator.defaultTimeout
    ) -> StartupCoordinator {
        StartupCoordinator(
            checkMaintenance: checkMaintenance ?? { false },
            validateRegularSession: validateRegularSession ?? { nil },
            resolvePostAuth: resolvePostAuth ?? { .authenticated(needsRecoveryKeyConsent: false) },
            clearExpiredBiometricState: clearExpiredBiometricState ?? {},
            timeout: timeout
        )
    }

    private func makeContext(
        biometricEnabled: Bool = false,
        manualBiometricRetryRequired: Bool = false
    ) -> StartupCoordinator.StartupContext {
        StartupCoordinator.StartupContext(
            biometricEnabled: biometricEnabled,
            manualBiometricRetryRequired: manualBiometricRetryRequired
        )
    }

    // MARK: - Basic Flow Tests

    @Test func start_noSession_returnsUnauthenticated() async {
        let sut = makeCoordinator()

        let result = await sut.start(context: makeContext())

        #expect(result == .unauthenticated)
    }

    @Test func start_withValidRegularSession_returnsAuthenticated() async {
        let sut = makeCoordinator(
            validateRegularSession: { [testUser] in testUser },
            resolvePostAuth: { .authenticated(needsRecoveryKeyConsent: false) }
        )

        let result = await sut.start(context: makeContext())

        if case .authenticated(let user, let destination) = result {
            #expect(user.id == testUser.id)
            #expect(destination == .authenticated(needsRecoveryKeyConsent: false))
        } else {
            Issue.record("Expected authenticated result")
        }
    }

    @Test func start_missingSession_withBiometric_clearsStaleBiometricCredentials() async {
        let expiredHandled = AtomicFlag()
        let sut = makeCoordinator(
            validateRegularSession: { nil },
            clearExpiredBiometricState: { expiredHandled.set() }
        )

        let result = await sut.start(context: makeContext(biometricEnabled: true))

        #expect(result == .biometricSessionExpired)
        #expect(expiredHandled.value == true)
    }

    @Test func start_maintenance_returnsMaintenance() async {
        let sut = makeCoordinator(
            checkMaintenance: { true }
        )

        let result = await sut.start(context: makeContext())

        #expect(result == .maintenance)
    }

    @Test func start_maintenanceNetworkError_returnsNetworkError() async {
        let sut = makeCoordinator(
            checkMaintenance: { throw URLError(.notConnectedToInternet) }
        )

        let result = await sut.start(context: makeContext())

        if case .networkError = result {
            // Success
        } else {
            Issue.record("Expected network error from maintenance check, got \(result)")
        }
    }

    @Test func start_maintenanceServerError_returnsMaintenance() async {
        struct MaintenanceBackendError: Error {}

        let sut = makeCoordinator(
            checkMaintenance: { throw MaintenanceBackendError() }
        )

        let result = await sut.start(context: makeContext())

        #expect(result == .maintenance)
    }

    @Test func start_networkError_returnsNetworkError() async {
        let sut = makeCoordinator(
            validateRegularSession: { throw URLError(.notConnectedToInternet) }
        )

        let result = await sut.start(context: makeContext())

        if case .networkError = result {
            // Success
        } else {
            Issue.record("Expected network error result, got \(result)")
        }
    }

    @Test func start_missingSession_withBiometric_returnsExpiredResult() async {
        let expiredHandled = AtomicFlag()
        let sut = makeCoordinator(
            validateRegularSession: { nil },
            clearExpiredBiometricState: {
                expiredHandled.set()
            }
        )

        let result = await sut.start(context: makeContext(biometricEnabled: true))

        #expect(result == .biometricSessionExpired)
        #expect(expiredHandled.value == true)
    }

    @Test func start_unknownSessionError_returnsNetworkErrorWithoutClearingCredentials() async {
        struct UnknownStartupError: Error {}

        let expiredHandled = AtomicFlag()
        let sut = makeCoordinator(
            validateRegularSession: { throw UnknownStartupError() },
            clearExpiredBiometricState: {
                expiredHandled.set()
            }
        )

        let result = await sut.start(context: makeContext(biometricEnabled: true))

        if case .networkError = result {
            // Expected retry state.
        } else {
            Issue.record("Expected .networkError, got \(result)")
        }
        #expect(expiredHandled.value == false)
    }

    @Test func start_manualBiometricRetryRequired_returnsUnauthenticated() async {
        let sut = makeCoordinator(
            validateRegularSession: { [testUser] in testUser }
        )

        let result = await sut.start(context: makeContext(manualBiometricRetryRequired: true))

        #expect(result == .unauthenticated)
    }

    // MARK: - Re-entrancy Tests

    @Test func start_whileRunning_cancelsPreviousRun() async {
        let startedFirst = AtomicFlag()
        let continueFirst = AtomicFlag()
        let firstCallCompleted = AtomicFlag()

        let sut = makeCoordinator(
            validateRegularSession: {
                if !startedFirst.value {
                    startedFirst.set()
                    // Wait to be cancelled
                    while !continueFirst.value {
                        try await Task.sleep(for: .milliseconds(10))
                        if Task.isCancelled { throw CancellationError() }
                    }
                    firstCallCompleted.set()
                }
                return nil
            }
        )

        // Start first run
        let firstTask = Task {
            await sut.start(context: makeContext())
        }

        // Wait for first run to start
        await waitForCondition(timeout: .milliseconds(500), "first run must start") {
            startedFirst.value
        }

        // Start second run (should cancel first)
        let secondResult = await sut.start(context: makeContext())

        // Allow first to continue (it should be cancelled)
        continueFirst.set()
        let firstResult = await firstTask.value

        #expect(firstResult == .cancelled)
        #expect(secondResult == .unauthenticated)
        #expect(firstCallCompleted.value == false)
    }

    @Test func retry_afterFailure_runsAgain() async {
        let callCount = AtomicProperty<Int>(0)
        let sut = makeCoordinator(
            validateRegularSession: { [testUser] in
                callCount.increment()
                if callCount.value == 1 {
                    throw URLError(.networkConnectionLost)
                }
                return testUser
            }
        )

        // First attempt hits a transient network error (URLError) — this now surfaces the
        // retry UI (.networkError), not a logout / credentials prompt.
        let firstResult = await sut.start(context: makeContext())
        if case .networkError = firstResult {} else {
            Issue.record("Expected .networkError on a transient first attempt, got \(firstResult)")
        }

        // Retry succeeds
        let retryResult = await sut.start(context: makeContext())
        if case .authenticated = retryResult {
            #expect(callCount.value == 2)
        } else {
            Issue.record("Expected authenticated on retry")
        }
    }

    @Test func regularValidation_urlCancelled_returnsCancelled() async {
        // A superseded startup run cancels its in-flight supabase.auth.session request, which
        // URLSession surfaces as URLError(.cancelled). It must map to .cancelled, NOT the stale
        // .networkError retry route an obsolete run would otherwise apply.
        let sut = makeCoordinator(
            validateRegularSession: { throw URLError(.cancelled) }
        )

        let result = await sut.start(context: makeContext())

        #expect(result == .cancelled)
    }
}

// MARK: - Timeout Tests

@Suite(.serialized)
struct StartupCoordinatorTimeoutTests {
    private let testUser = UserInfo(id: "timeout-user", email: "timeout@pulpe.app", firstName: "Timeout")

    private func makeCoordinator(
        checkMaintenance: (@Sendable () async throws -> Bool)? = nil,
        validateRegularSession: (@Sendable () async throws -> UserInfo?)? = nil,
        resolvePostAuth: (@Sendable () async -> PostAuthDestination)? = nil,
        timeout: Duration
    ) -> StartupCoordinator {
        StartupCoordinator(
            checkMaintenance: checkMaintenance ?? { false },
            validateRegularSession: validateRegularSession ?? { nil },
            resolvePostAuth: resolvePostAuth ?? { .authenticated(needsRecoveryKeyConsent: false) },
            timeout: timeout
        )
    }

    private func makeContext(
        biometricEnabled: Bool = false,
        manualBiometricRetryRequired: Bool = false
    ) -> StartupCoordinator.StartupContext {
        StartupCoordinator.StartupContext(
            biometricEnabled: biometricEnabled,
            manualBiometricRetryRequired: manualBiometricRetryRequired
        )
    }

    @Test func start_exceedsTimeout_returnsTimeout() async {
        let sut = makeCoordinator(
            validateRegularSession: {
                // Hang longer than the timeout
                try await Task.sleep(for: .seconds(10))
                return nil
            },
            timeout: .milliseconds(100)
        )

        let result = await sut.start(context: makeContext())

        #expect(result == .timeout)
    }

    @Test func start_completesBeforeTimeout_returnsNormalResult() async {
        let sut = makeCoordinator(
            validateRegularSession: { [testUser] in
                // Complete quickly
                try await Task.sleep(for: .milliseconds(10))
                return testUser
            },
            timeout: .seconds(5)
        )

        let result = await sut.start(context: makeContext())

        if case .authenticated(let user, _) = result {
            #expect(user.id == testUser.id)
        } else {
            Issue.record("Expected authenticated result, got \(result)")
        }
    }

    @Test func start_timeout_cancelsHangingOperation() async {
        let operationCancelled = AtomicFlag()

        let sut = makeCoordinator(
            validateRegularSession: {
                do {
                    try await Task.sleep(for: .seconds(10))
                    return nil
                } catch is CancellationError {
                    operationCancelled.set()
                    throw CancellationError()
                }
            },
            timeout: .milliseconds(100)
        )

        let result = await sut.start(context: makeContext())

        #expect(result == .timeout)
        // Give the cancellation a moment to propagate
        await waitForCondition(timeout: .milliseconds(200), "operation should be cancelled") {
            operationCancelled.value
        }
    }

    @Test func retry_afterTimeout_runsCleanStartup() async {
        let callCount = AtomicProperty<Int>(0)

        let sut = makeCoordinator(
            validateRegularSession: { [testUser] in
                callCount.increment()
                if callCount.value == 1 {
                    // First call hangs
                    try await Task.sleep(for: .seconds(10))
                    return nil
                }
                // Second call succeeds quickly
                return testUser
            },
            timeout: .milliseconds(100)
        )

        // First attempt times out
        let firstResult = await sut.start(context: makeContext())
        #expect(firstResult == .timeout)

        // Retry with longer timeout succeeds
        let retryCoordinator = makeCoordinator(
            validateRegularSession: { [testUser] in testUser },
            timeout: .seconds(5)
        )
        let retryResult = await retryCoordinator.start(context: makeContext())
        if case .authenticated = retryResult {
            // Success
        } else {
            Issue.record("Expected authenticated on retry, got \(retryResult)")
        }
    }

    @Test func start_biometricEnabled_stillTimesOut() async {
        let sut = makeCoordinator(
            validateRegularSession: {
                try await Task.sleep(for: .seconds(10))
                return nil
            },
            timeout: .milliseconds(100)
        )

        let result = await sut.start(context: makeContext(biometricEnabled: true))

        #expect(result == .timeout)
    }
}
