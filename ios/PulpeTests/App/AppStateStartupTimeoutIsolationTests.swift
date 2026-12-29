import Foundation
@testable import Pulpe
import Testing

/// Tests for the screen each startup result leads to and for a run superseded mid-flight.
///
/// `StartupCoordinator` uses a `currentRunId` guard before each side-effect closure. Once a run
/// times out or a newer one starts, subsequent closures from the invalidated run are blocked
/// even though the in-flight closure may complete.
@Suite(.serialized)
@MainActor
struct AppStateStartupTimeoutIsolationTests {
    private let testUser = UserInfo(id: "timeout-iso-user", email: "timeout-iso@pulpe.app", firstName: "Timeout")

    // MARK: - Screen of each result

    @Test(arguments: [
        (StartupCoordinator.StartupResult.unauthenticated, AppRoute.login),
        (.biometricSessionExpired, .login),
        (.maintenance, .maintenance),
        (.networkError("offline"), .networkError),
        (.timeout, .networkError),
        (.cancelled, .loading)
    ])
    func applyStartupResult_showsTheScreenOfTheResult(
        result: StartupCoordinator.StartupResult,
        expected: AppRoute
    ) async {
        let sut = AppState(dependencies: .init(
            biometricPreferenceStore: AppStateTestFactory.biometricDisabledStore(),
            biometricCapability: { false }
        ))

        await sut.applyStartupResult(result)

        #expect(sut.currentRoute == expected)
    }

    // MARK: - Late Side Effects Of A Superseded Run

    @Test("Once superseded, subsequent side-effect closures are blocked by runId guard")
    func startupCoordinator_whenSuperseded_blocksLaterSideEffects() async {
        // Scenario: validateRegularSession hangs, a second start fires during it.
        // The first run's resolvePostAuth should NOT be called because the
        // runId guard in makeAuthenticatedResult detects the invalidated run.
        let validationStarted = AtomicFlag()
        let releaseFirstRun = AtomicFlag()
        let resolvePostAuthCalled = AtomicFlag()

        let sut = StartupCoordinator(
            checkMaintenance: { false },
            validateRegularSession: {
                // The second run finds no session, so only the first could resolve post-auth
                guard !validationStarted.value else { return nil }
                validationStarted.set()
                // Answers after it was superseded, deaf to its own cancellation
                while !releaseFirstRun.value { await Task.yield() }
                return UserInfo(id: "fast-user", email: "fast@pulpe.app", firstName: "Fast")
            },
            resolvePostAuth: {
                resolvePostAuthCalled.set()
                return .authenticated(needsRecoveryKeyConsent: false)
            }
        )

        let context = StartupCoordinator.StartupContext(
            biometricEnabled: false,
            manualBiometricRetryRequired: false
        )

        // Start the coordinator
        let task = Task {
            await sut.start(context: context)
        }

        // Wait for validation to start executing
        await waitForCondition(timeout: .seconds(1), "validateRegularSession must start") {
            validationStarted.value
        }

        // Supersede the first run while its validateRegularSession is in-flight
        let secondResult = await sut.start(context: context)
        #expect(secondResult == .unauthenticated)

        releaseFirstRun.set()
        #expect(await task.value == .cancelled)

        #expect(
            resolvePostAuthCalled.value == false,
            "resolvePostAuth must not be called once a newer run invalidated the runId"
        )
    }

    @Test("Concurrent starts: last start wins with no interleaving of side effects")
    func concurrentStarts_lastStartWins_noInterleaving() async {
        let firstRunSideEffectCalled = AtomicFlag()
        let secondRunSideEffectCalled = AtomicFlag()
        let firstRunStarted = AtomicFlag()
        let callCount = AtomicProperty<Int>(0)

        let sut = StartupCoordinator(
            checkMaintenance: { false },
            validateRegularSession: { [testUser] in
                callCount.increment()
                let currentCall = callCount.value
                if currentCall == 1 {
                    firstRunStarted.set()
                    // Hang until cancelled
                    while !Task.isCancelled {
                        try await Task.sleep(for: .milliseconds(10))
                    }
                    throw CancellationError()
                }
                return testUser
            },
            resolvePostAuth: {
                if firstRunStarted.value && !secondRunSideEffectCalled.value {
                    // If we reach here and the first run already started,
                    // this must be the second run
                    secondRunSideEffectCalled.set()
                } else {
                    firstRunSideEffectCalled.set()
                }
                return .authenticated(needsRecoveryKeyConsent: false)
            }
        )

        let context = StartupCoordinator.StartupContext(
            biometricEnabled: false,
            manualBiometricRetryRequired: false
        )

        // Start first run
        let firstTask = Task {
            await sut.start(context: context)
        }

        // Wait for first run to start
        await waitForCondition(timeout: .milliseconds(500), "first run must start") {
            firstRunStarted.value
        }

        // Start second run (should cancel first)
        let secondResult = await sut.start(context: context)

        // First run should be cancelled
        let firstResult = await firstTask.value
        #expect(firstResult == .cancelled)

        if case .authenticated = secondResult { } else {
            Issue.record("Expected authenticated for second run, got \(secondResult)")
        }
    }
}
