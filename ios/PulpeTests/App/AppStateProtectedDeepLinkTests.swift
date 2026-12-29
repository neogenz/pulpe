import Foundation
@testable import Pulpe
import Testing

@Suite(.serialized)
@MainActor
struct AppStateProtectedDeepLinkTests {
    private let pinResolver = MockPostAuthResolver(
        destination: .needsPinEntry(needsRecoveryKeyConsent: false)
    )
    private let testUser = UserInfo(id: "link-user", email: "link@pulpe.app", firstName: "Link")

    private func makeAuthenticatedSUT(
        clock: AtomicProperty<Date>
    ) async -> AppState {
        let sut = AppState(dependencies: .init(postAuthResolver: pinResolver, nowProvider: { clock.value }))
        sut.biometricEnabled = false
        await sut.resolvePostAuth(user: testUser)
        await sut.completePinEntry()
        return sut
    }

    @Test func authenticatedWithoutBackground_opens() async {
        let sut = await makeAuthenticatedSUT(clock: AtomicProperty(Date(timeIntervalSince1970: 0)))

        #expect(sut.canOpenProtectedDeepLink)
    }

    @Test func backgroundUnderGracePeriod_opens() async {
        let now = AtomicProperty(Date(timeIntervalSince1970: 0))
        let sut = await makeAuthenticatedSUT(clock: now)

        sut.handleEnterBackground()
        now.set(Date(timeIntervalSince1970: 29))

        #expect(sut.canOpenProtectedDeepLink)
    }

    @Test func linkBeforeLockFlipsAuthState_waits() async {
        let now = AtomicProperty(Date(timeIntervalSince1970: 0))
        let sut = await makeAuthenticatedSUT(clock: now)

        sut.handleEnterBackground()
        now.set(Date(timeIntervalSince1970: 30))

        #expect(sut.authState == .authenticated)
        #expect(!sut.canOpenProtectedDeepLink)
    }

    @Test func whileRestoringSession_waits() async {
        let now = AtomicProperty(Date(timeIntervalSince1970: 0))
        let sut = await makeAuthenticatedSUT(clock: now)

        sut.handleEnterBackground()
        now.set(Date(timeIntervalSince1970: 30))
        sut.prepareForForeground()
        // Face ID runs after the foreground pass has consumed the background date.
        sut.sessionLifecycleCoordinator.clearBackgroundDate()

        #expect(!sut.sessionLifecycleCoordinator.isBackgroundLockRequired)
        #expect(sut.isRestoringSession)
        #expect(!sut.canOpenProtectedDeepLink)
    }

    @Test func pinScreenWaits_thenOpensAfterPinEntry() async {
        let now = AtomicProperty(Date(timeIntervalSince1970: 0))
        let sut = await makeAuthenticatedSUT(clock: now)

        sut.handleEnterBackground()
        now.set(Date(timeIntervalSince1970: 30))
        sut.prepareForForeground()
        await sut.handleEnterForeground()

        #expect(sut.authState == .needsPinEntry)
        #expect(!sut.canOpenProtectedDeepLink)

        await sut.completePinEntry()

        #expect(sut.authState == .authenticated)
        #expect(sut.canOpenProtectedDeepLink)
    }

    @Test func loadingState_waits() {
        let sut = AppState(dependencies: .init(nowProvider: { Date(timeIntervalSince1970: 0) }))

        #expect(sut.authState == .loading)
        #expect(!sut.canOpenProtectedDeepLink)
    }

    @Test func needsPinEntryState_waits() async {
        let sut = AppState(dependencies: .init(
            postAuthResolver: pinResolver,
            nowProvider: { Date(timeIntervalSince1970: 0) }
        ))
        await sut.resolvePostAuth(user: testUser)

        #expect(sut.authState == .needsPinEntry)
        #expect(!sut.canOpenProtectedDeepLink)
    }
}
