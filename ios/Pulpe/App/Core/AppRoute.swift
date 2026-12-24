/// The screen the root view shows, derived from the state by `AppState.currentRoute`.
enum AppRoute: Equatable, Sendable {
    case loading
    case maintenance

    /// Startup could not reach the server: retry screen.
    case networkError

    case login

    /// First PIN of a new account.
    case pinSetup
    case recoveryKeyConsent
    case recoveryKeyPresentation

    /// PIN of a returning user.
    case pinEntry(canUseBiometric: Bool)
    case pinRecovery
    case main
}
