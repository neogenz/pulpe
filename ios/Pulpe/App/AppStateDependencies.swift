import Foundation
import Supabase

/// Groups all external dependencies for AppState construction. Every default is the production value.
struct AppStateDependencies {
    // MARK: - Services

    var authService: AuthService = .shared
    var biometricService: BiometricService = .shared
    var clientKeyManager: ClientKeyManager = .shared
    var keychainManager: any KeychainEmailStoring = KeychainManager.shared
    var encryptionAPI: EncryptionAPI = .shared
    var postAuthResolver: (any PostAuthResolving)?

    // MARK: - Biometric Configuration

    var biometricPreferenceStore = BiometricPreferenceStore()
    var biometricCapability: (@Sendable () -> Bool)?
    var biometricAuthenticate: (@Sendable () async throws -> Void)?
    var storeBiometricKey: (@Sendable () async -> Bool)?
    var resolveBiometricKey: (@Sendable () async -> String?)?
    var validateBiometricKey: (@Sendable (String) async -> Bool)?
    var biometricOptOutStore: (any BiometricOptOutStoring)?

    // MARK: - Recovery

    var setupRecoveryKey: (@Sendable () async throws -> String)?

    // MARK: - Session Validators

    var validateRegularSession: (@Sendable () async throws -> UserInfo?)?
    var deleteAccountRequest: (@Sendable () async throws -> DeleteAccountResponse)?

    /// Override for the sign-out side-effect. Defaults to `authService.logout(scope:)`.
    /// Primarily a test seam — production should leave this `nil`.
    var performSignOut: (@Sendable (SignOutScope) async throws -> Void)?

    // MARK: - Maintenance

    var maintenanceChecking: @Sendable () async throws -> Bool = {
        try await MaintenanceService.shared.checkStatus()
    }

    // MARK: - Utilities

    var nowProvider: @Sendable () -> Date = { Date() }

    /// Upper bound on the foreground biometric unlock (PUL-279). Test seam — production
    /// leaves this at `AppConfiguration.foregroundUnlockTimeout`.
    var foregroundUnlockTimeout: Duration = AppConfiguration.foregroundUnlockTimeout

    // MARK: - Auth Flags & Widget

    var flagsStore: any AppAuthFlagsStoring = AppAuthFlagsStore()
    var widgetSyncing: any WidgetSyncing = WidgetSyncAdapter()

    // MARK: - Onboarding Closures

    var createTemplate: @MainActor (BudgetTemplateCreateFromOnboarding) async throws -> BudgetTemplate = { data in
        try await TemplateService.shared.createTemplateFromOnboarding(data)
    }
    var createBudget: @MainActor (BudgetCreate) async throws -> Budget = { data in
        try await BudgetService.shared.createBudget(data)
    }
}
