import Foundation
@testable import Pulpe
import Testing

@Suite(.serialized)
@MainActor
struct ResetPasswordDeepLinkRoutingTests {
    private let testURL = URL(
        string: "https://app.pulpe.app/reset-password#access_token=test&type=recovery"
    ) ?? URL(fileURLWithPath: "/")

    // MARK: - URL Routing Tests

    @Test func routing_acceptsOnlyOwnedResetUniversalLink() throws {
        let destination = DeepLinkDestination.resolve(testURL)

        #expect(destination == .resetPassword(url: testURL))
    }

    @Test func routing_rejectsUnownedOrLegacyResetLinks() throws {
        let rejectedURLs = try [
            "http://app.pulpe.app/reset-password",
            "https://example.com/reset-password",
            "https://pulpe.app/reset-password",
            "https://app.pulpe.app/app/reset-password",
            "https://app.pulpe.app/reset-password/",
            "pulpe://reset-password"
        ].map { try #require(URL(string: $0)) }

        for url in rejectedURLs {
            #expect(DeepLinkDestination.resolve(url) == nil)
        }
    }

    @Test func routing_preservesNonSensitivePrivateLinks() throws {
        let budgetId = "11111111-1111-1111-8111-111111111111"
        let addExpenseURL = try #require(
            URL(string: "pulpe://add-expense?budgetId=\(budgetId)")
        )
        let budgetURL = try #require(URL(string: "pulpe://budget?id=\(budgetId)"))

        #expect(DeepLinkDestination.resolve(addExpenseURL) == .addExpense(budgetId: budgetId))
        #expect(DeepLinkDestination.resolve(budgetURL) == .viewBudget(budgetId: budgetId))
    }

    @Test(arguments: [AppState.AuthStatus.needsPinSetup, .needsPinEntry, .needsPinRecovery])
    func deepLinkOnAPinScreen_isConsumedAndDropped(authState: AppState.AuthStatus) {
        let handler = DeepLinkHandler()
        handler.setPending(.resetPassword(url: testURL))

        #expect(handler.processResetPassword(authState: authState) == .dropped)
        #expect(handler.processResetPassword(authState: authState) == .noPending)
    }

    // MARK: - Integration with AppState

    @Test func deepLinkDuringLoading_isNotConsumed() async {
        let sut = AppState()
        #expect(sut.authState == .loading)

        // Simulate deep link arriving during loading
        let handler = DeepLinkHandler()
        handler.setPending(.resetPassword(url: testURL))

        #expect(handler.processResetPassword(authState: sut.authState) == .deferred)
        #expect(handler.processResetPassword(authState: sut.authState) == .deferred)
    }

    @Test func deepLinkWhenUnauthenticated_isConsumedAndPresented() async {
        let sut = AppState()
        sut.authState = .unauthenticated

        let handler = DeepLinkHandler()
        handler.setPending(.resetPassword(url: testURL))

        let result = handler.processResetPassword(authState: sut.authState)

        #expect(result == .present(testURL))
        #expect(handler.processResetPassword(authState: sut.authState) == .noPending)
    }

    @Test func deepLinkWhenAuthenticated_isConsumedAndDropped() async {
        let pinResolver = MockPostAuthResolver(
            destination: .needsPinEntry(needsRecoveryKeyConsent: false)
        )
        let testUser = UserInfo(id: "test", email: "test@pulpe.app", firstName: "Test")
        let sut = AppState(dependencies: .init(postAuthResolver: pinResolver))

        await sut.resolvePostAuth(user: testUser)
        await sut.completePinEntry()
        #expect(sut.authState == .authenticated)

        let handler = DeepLinkHandler()
        handler.setPending(.resetPassword(url: testURL))

        let result = handler.processResetPassword(authState: sut.authState)

        #expect(result == .dropped)
        #expect(handler.processResetPassword(authState: sut.authState) == .noPending)
    }

    @Test func deferredDeepLink_isPresentedWhenAuthStateBecomesUnauthenticated() async {
        let sut = AppState()
        #expect(sut.authState == .loading)

        let handler = DeepLinkHandler()
        handler.setPending(.resetPassword(url: testURL))

        // First attempt during loading - deferred
        let firstResult = handler.processResetPassword(authState: sut.authState)
        #expect(firstResult == .deferred)

        // Auth state changes to unauthenticated
        sut.authState = .unauthenticated

        // Second attempt - now presented
        let secondResult = handler.processResetPassword(authState: sut.authState)
        #expect(secondResult == .present(testURL))
        #expect(handler.processResetPassword(authState: sut.authState) == .noPending)
    }

    @Test func deferredDeepLink_isDroppedWhenAuthStateBecomesAuthenticated() async {
        let pinResolver = MockPostAuthResolver(
            destination: .needsPinEntry(needsRecoveryKeyConsent: false)
        )
        let testUser = UserInfo(id: "test", email: "test@pulpe.app", firstName: "Test")
        let sut = AppState(dependencies: .init(postAuthResolver: pinResolver))
        #expect(sut.authState == .loading)

        let handler = DeepLinkHandler()
        handler.setPending(.resetPassword(url: testURL))

        // First attempt during loading - deferred
        let firstResult = handler.processResetPassword(authState: sut.authState)
        #expect(firstResult == .deferred)

        // Auth state changes to authenticated (user was already logged in)
        await sut.resolvePostAuth(user: testUser)
        await sut.completePinEntry()
        #expect(sut.authState == .authenticated)

        // Second attempt - now dropped
        let secondResult = handler.processResetPassword(authState: sut.authState)
        #expect(secondResult == .dropped)
        #expect(handler.processResetPassword(authState: sut.authState) == .noPending)
    }
}
