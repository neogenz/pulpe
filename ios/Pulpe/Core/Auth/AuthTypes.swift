import Foundation

// MARK: - Auth Errors

enum AuthServiceError: LocalizedError, Equatable {
    case signupFailed(String)
    case loginFailed(String)
    /// Post-auth resolution determined the user is no longer authenticated
    /// (vault-status returned 401 even after a refresh attempt).
    case sessionExpired
    /// Persist refused a blank first name — never write empty `user_metadata.firstName`.
    case emptyFirstName

    /// Catalog key for the empty-name prompt. Shared with `AuthErrorLocalizer`.
    static let emptyFirstNamePrompt: String.LocalizationValue = "Saisis ton prénom"

    var errorDescription: String? {
        switch self {
        case .signupFailed(let message):
            return AppLocale.string("L'inscription n'a pas abouti — \(message)")
        case .loginFailed(let message):
            return AppLocale.string("La connexion n'a pas abouti — \(message)")
        case .sessionExpired:
            return AppLocale.string("Ta session a expiré, reconnecte-toi")
        case .emptyFirstName:
            return AppLocale.string(Self.emptyFirstNamePrompt)
        }
    }
}

// MARK: - Response Types

/// Auth provider that created the Supabase user.
/// Used to disambiguate email signup from OAuth during post-auth routing.
enum AuthProvider: String, Codable, Equatable, Sendable {
    case email
    case apple
    case google

    /// Maps a Supabase `app_metadata.provider` value to an `AuthProvider`.
    /// Supabase uses lowercase strings like "email", "apple", "google", but some
    /// deployments may return "apple.com" or "google.com" — accept both.
    static func fromSupabase(_ rawValue: String) -> AuthProvider? {
        switch rawValue.lowercased() {
        case "email": return .email
        case "apple", "apple.com": return .apple
        case "google", "google.com": return .google
        default: return nil
        }
    }
}

struct UserInfo: Codable, Equatable, Sendable {
    let id: String
    let email: String
    var firstName: String?
    let provider: AuthProvider?
    /// OAuth profile photo URL from Supabase `user_metadata` (`avatar_url` / `picture`).
    /// Present for Google sign-in; Apple and email provide none (avatar falls back to initials).
    var avatarUrl: String?
    /// Mirrored from Supabase `auth.users.app_metadata.early_adopter` — PostHog feature flag target.
    var isEarlyAdopter: Bool = false

    init(id: String, email: String, firstName: String? = nil,
         provider: AuthProvider? = nil, avatarUrl: String? = nil, isEarlyAdopter: Bool = false) {
        self.id = id
        self.email = email
        self.firstName = firstName
        self.provider = provider
        self.avatarUrl = avatarUrl
        self.isEarlyAdopter = isEarlyAdopter
    }
}

/// Nothing in it is read, but decoding it still refuses an answer that says `success: false`.
struct DeleteAccountResponse: Decodable, Sendable {}

struct PasswordRecoveryContext: Equatable, Sendable {
    let userId: String
    let email: String
    let firstName: String?
    let hasVaultCodeConfigured: Bool
}
