import Foundation
import OSLog

/// Result of processing a reset password deep link.
enum ResetPasswordProcessResult: Equatable, Sendable {
    /// The link was deferred for later processing.
    case deferred

    /// The link should be presented with the given URL.
    case present(URL)

    /// The link was dropped (not applicable in current state).
    case dropped

    /// No pending reset password link to process.
    case noPending
}

/// Holds a deep link until the auth state says what to do with it.
@MainActor
final class DeepLinkHandler {
    private var pending: DeepLinkDestination?

    func setPending(_ destination: DeepLinkDestination) {
        pending = destination
        Logger.app.debug("[DEEPLINK] Queued destination")
    }

    func processResetPassword(authState: AppState.AuthStatus) -> ResetPasswordProcessResult {
        guard case .resetPassword(let url) = pending else { return .noPending }

        switch authState {
        case .loading:
            // Not known yet whether the user is signed in: wait.
            Logger.app.debug("[DEEPLINK] Reset password deferred (auth state: \(String(describing: authState)))")
            return .deferred
        case .unauthenticated:
            pending = nil
            Logger.app.info("[DEEPLINK] Presenting reset password flow")
            return .present(url)
        case .needsPinSetup, .needsPinEntry, .needsPinRecovery, .authenticated:
            pending = nil
            Logger.app.info("[DEEPLINK] Dropped reset password link (auth state: \(String(describing: authState)))")
            return .dropped
        }
    }
}
