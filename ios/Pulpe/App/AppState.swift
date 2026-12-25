import OSLog
import Supabase
import SwiftUI

@Observable @MainActor
// swiftlint:disable:next type_body_length
final class AppState {
    // MARK: - Auth State

    enum AuthStatus: Equatable {
        case loading
        case unauthenticated
        case needsPinSetup
        case needsPinEntry
        case needsPinRecovery
        case authenticated
    }

    enum RecoveryFlowState: Equatable, Sendable {
        case idle
        case consentPrompt
        case generatingKey
        case presentingKey(String)

        var isModalActive: Bool {
            switch self {
            case .idle: return false
            case .consentPrompt, .generatingKey, .presentingKey: return true
            }
        }
    }

    enum AuthCompletionContext: String, Sendable {
        case pinSetup = "pin_setup"
        case pinEntry = "pin_entry"
        case pinRecovery = "pin_recovery"
        case recoveryKeyConflict = "recovery_key_conflict"
        case recoveryKeyError = "recovery_key_error"
        case recoveryKeyDeclined = "recovery_key_declined"
        case recoveryKeyPresented = "recovery_key_presented"
        case directAuthenticated = "direct_authenticated"

        var reason: String { rawValue }

        var allowsAutomaticEnrollment: Bool {
            switch self {
            case .pinSetup, .pinEntry, .pinRecovery,
                 .recoveryKeyConflict, .recoveryKeyError,
                 .recoveryKeyDeclined, .recoveryKeyPresented:
                return true
            case .directAuthenticated:
                return false
            }
        }
    }

    enum LogoutSource {
        case userInitiated
        case system
    }

    var authState: AuthStatus = .loading {
        didSet { if authState != .needsPinEntry { biometricAskedBeforePinEntry = false } }
    }
    var currentUser: UserInfo?
    var showPostAuthError = false

    // MARK: - Maintenance & Network State

    var isInMaintenance = false
    var isNetworkUnavailable = false

    // MARK: - Navigation

    var selectedTab: Tab = .currentMonth
    var currentMonthPath = NavigationPath()
    /// Mouvements or À pointer shows above the Accueil: both list the month the tab's « + » writes into.
    var homeListOnTop = false
    /// « À remettre » asked from the global « + »: the accueil's tab opens the month's budget
    /// page with the withdrawal preview, then clears it (PUL-292).
    var pendingSavingsWithdrawal: SavingsWithdrawalRequest?
    var budgetPath = NavigationPath()
    /// Month shown beside the budgets list on a regular-width window (the open iPhone Duo).
    var budgetSelection: String?
    /// Set by `BudgetsTab` while that list sits beside its month: a month opened from outside
    /// (the widget) then becomes the selection instead of a second page pushed on top.
    var showsBudgetMonthBesideList = false
    var savingsGoalsPath = NavigationPath()
    var netWorthPath = NavigationPath()
    var templatePath = NavigationPath()
    /// Bumped when a model is edited or deleted on its page, so the list beside or under it reloads.
    var templatesVersion = 0
    // Pushing and popping these live in `AppState+Navigation.swift`.

    // MARK: - Returning User

    var hasReturningUser: Bool = false

    /// A user whose onboarding was interrupted and needs to resume via a fresh
    /// `OnboardingFlow`. The case determines whether persisted storage is wiped
    /// (social: fresh slate) or restored (email: resume at persisted step).
    var pendingOnboardingUser: PendingOnboardingUser?

    /// Identity token for the current onboarding session. Regenerated on abandon
    /// to force `OnboardingFlow` to re-instantiate from scratch — SwiftUI reuses
    /// the view otherwise, keeping stale `@State` (e.g. `currentStep`) in memory.
    var onboardingSessionID = UUID()

    /// Set on the fresh onboarding `.pinSetup` path only (never biometric/resume); drives the one-time handoff.
    var justCompletedOnboarding = false

    /// PIN + recovery ran inside the onboarding flow — stored so `retryOnboardingPostAuth` routes like the original call.
    var onboardingPinConfiguredMidFlow = false

    var pendingOnboardingData: BudgetTemplateCreateFromOnboarding? {
        get { onboardingBootstrapper.pendingOnboardingData }
        set { onboardingBootstrapper.setPendingData(newValue) }
    }

    // MARK: - Biometric (delegated to BiometricManager)

    let biometric: BiometricManager
    @ObservationIgnored let enrollmentPolicy: BiometricAutomaticEnrollmentPolicy

    let recoveryFlowCoordinator: RecoveryFlowCoordinator
    @ObservationIgnored let onboardingBootstrapper: OnboardingBootstrapper

    /// `biometricError` stays on AppState — used for session expiry messages, not just biometric.
    var biometricError: String?

    var biometricEnabled: Bool {
        get { biometric.isEnabled }
        set { biometric.isEnabled = newValue }
    }

    var biometricCredentialsAvailable: Bool {
        get { biometric.credentialsAvailable }
        set { biometric.credentialsAvailable = newValue }
    }

    // MARK: - Recovery Key UI (delegated to RecoveryFlowCoordinator)

    var recoveryFlowState: RecoveryFlowState {
        recoveryFlowCoordinator.recoveryFlowState
    }

    var isRecoveryConsentVisible: Bool {
        get { recoveryFlowCoordinator.isRecoveryConsentVisible }
        set { if !newValue { recoveryFlowCoordinator.setIdle() } }
    }

    var isRecoveryKeySheetVisible: Bool {
        get { recoveryFlowCoordinator.isRecoveryKeySheetVisible }
        set { if !newValue { recoveryFlowCoordinator.setIdle() } }
    }

    var recoveryKeyForPresentation: String? {
        recoveryFlowCoordinator.recoveryKeyForPresentation
    }

    // MARK: - Session Lifecycle (delegated to SessionLifecycleCoordinator)

    @ObservationIgnored let sessionLifecycleCoordinator: SessionLifecycleCoordinator
    @ObservationIgnored let startupCoordinator: StartupCoordinator

    var isRestoringSession: Bool { sessionLifecycleCoordinator.isRestoringSession }

    var lastLockReason: AppFlowState.LockReason = .coldStart

    /// A return from the background asked for Face ID and landed on the PIN screen anyway:
    /// that screen asking again on its own, right after a cancel, read as Face ID in a loop.
    var biometricAskedBeforePinEntry = false

    var backgroundRefreshTask: Task<Void, Never>?
    var isLoggingOut = false
    var isBootstrapped = false
    var returningUserFlagLoaded = false

    /// Serialized event queue for async events to prevent race conditions.
    @ObservationIgnored private(set) lazy var eventQueue: AppFlowEventQueue = {
        AppFlowEventQueue { [weak self] event in
            await self?.handleAsyncEvent(event)
        }
    }()

    // MARK: - Services

    let authService: AuthService
    let clientKeyManager: ClientKeyManager
    let keychainManager: any KeychainEmailStoring
    let encryptionAPI: EncryptionAPI
    let postAuthResolver: any PostAuthResolving
    let validateRegularSession: @Sendable () async throws -> UserInfo?
    let deleteAccountRequest: @Sendable () async throws -> DeleteAccountResponse
    let performSignOut: @Sendable (SignOutScope) async throws -> Void
    @ObservationIgnored let flagsStore: any AppAuthFlagsStoring
    @ObservationIgnored let widgetSyncing: any WidgetSyncing
    @ObservationIgnored let maintenanceChecking: @Sendable () async throws -> Bool

    // MARK: - Session Data Reset

    var sessionDataResetter: (any SessionDataResetting)?

    // MARK: - Toast

    let toastManager = ToastManager()

    init(dependencies: AppStateDependencies = .default) {
        let deps = dependencies
        let biometricService = deps.biometricService
        let biometricCapability = deps.biometricCapability ?? { [biometricService] in
            biometricService.canUseBiometrics()
        }
        let biometricAuthenticate = deps.biometricAuthenticate ?? { [biometricService] in
            try await biometricService.authenticate()
        }
        self.authService = deps.authService
        self.clientKeyManager = deps.clientKeyManager
        self.keychainManager = deps.keychainManager
        self.encryptionAPI = deps.encryptionAPI
        self.postAuthResolver = Self.makePostAuthResolver(deps)
        self.validateRegularSession =
            deps.validateRegularSession ?? Self.defaultValidateRegularSession(deps.authService)
        self.deleteAccountRequest = Self.makeDeleteAccountRequest(deps)
        self.performSignOut = Self.makePerformSignOut(deps)
        self.flagsStore = deps.flagsStore
        self.widgetSyncing = deps.widgetSyncing
        self.maintenanceChecking = deps.maintenanceChecking

        self.biometric = BiometricManager(
            preferenceStore: deps.biometricPreferenceStore,
            clientKeyManager: deps.clientKeyManager,
            capability: biometricCapability,
            authenticate: biometricAuthenticate,
            storeKey: deps.storeBiometricKey,
            resolveKey: deps.resolveBiometricKey
                ?? BiometricManager.defaultResolveKey(deps.clientKeyManager),
            validateKey: deps.validateBiometricKey
                ?? BiometricManager.defaultValidateKey(deps.encryptionAPI)
        )
        self.enrollmentPolicy = BiometricAutomaticEnrollmentPolicy(
            optOutStore: deps.biometricOptOutStore ?? UserDefaultsBiometricOptOutStore()
        )

        let coordinators = Self.makeCoordinators(
            deps: deps, biometric: self.biometric,
            validateRegularSession: self.validateRegularSession,
            postAuthResolver: self.postAuthResolver,
            toastManager: toastManager
        )
        self.recoveryFlowCoordinator = coordinators.recovery
        self.onboardingBootstrapper = coordinators.onboarding
        self.sessionLifecycleCoordinator = coordinators.session
        self.startupCoordinator = coordinators.startup
    }

    private struct Coordinators {
        let recovery: RecoveryFlowCoordinator
        let onboarding: OnboardingBootstrapper
        let session: SessionLifecycleCoordinator
        let startup: StartupCoordinator
    }

    private static func makeCoordinators(
        deps: AppStateDependencies,
        biometric: BiometricManager,
        validateRegularSession: @escaping @Sendable () async throws -> UserInfo?,
        postAuthResolver: any PostAuthResolving,
        toastManager: ToastManager
    ) -> Coordinators {
        let recovery: RecoveryFlowCoordinator
        if let setupRecoveryKey = deps.setupRecoveryKey {
            recovery = RecoveryFlowCoordinator(
                setupRecoveryKey: setupRecoveryKey,
                toastManager: toastManager
            )
        } else {
            recovery = RecoveryFlowCoordinator(
                encryptionAPI: deps.encryptionAPI,
                toastManager: toastManager
            )
        }
        let onboarding = OnboardingBootstrapper(
            createTemplate: deps.createTemplate,
            createBudget: deps.createBudget,
            toastManager: toastManager
        )
        let session = SessionLifecycleCoordinator(
            biometric: biometric,
            clientKeyManager: deps.clientKeyManager,
            nowProvider: deps.nowProvider,
            foregroundUnlockTimeout: deps.foregroundUnlockTimeout
        )
        let startup = StartupCoordinator(
            checkMaintenance: deps.maintenanceChecking,
            validateRegularSession: validateRegularSession,
            resolvePostAuth: { await postAuthResolver.resolve() },
            clearExpiredBiometricState: { [biometric] in
                await biometric.handleSessionExpired()
            }
        )
        return Coordinators(
            recovery: recovery,
            onboarding: onboarding,
            session: session,
            startup: startup
        )
    }

    /// Backward-compatible convenience init — delegates to `init(dependencies:)`.
    /// Preserves the existing call-site API used by all tests.
    convenience init(
        authService: AuthService = .shared,
        biometricService: BiometricService = .shared,
        clientKeyManager: ClientKeyManager = .shared,
        keychainManager: any KeychainEmailStoring = KeychainManager.shared,
        encryptionAPI: EncryptionAPI = .shared,
        postAuthResolver: (any PostAuthResolving)? = nil,
        biometricPreferenceStore: BiometricPreferenceStore = BiometricPreferenceStore(),
        biometricCapability: (@Sendable () -> Bool)? = nil,
        biometricAuthenticate: (@Sendable () async throws -> Void)? = nil,
        storeBiometricKey: (@Sendable () async -> Bool)? = nil,
        resolveBiometricKey: (@Sendable () async -> String?)? = nil,
        validateBiometricKey: (@Sendable (String) async -> Bool)? = nil,
        biometricOptOutStore: (any BiometricOptOutStoring)? = nil,
        setupRecoveryKey: (@Sendable () async throws -> String)? = nil,
        validateRegularSession: (@Sendable () async throws -> UserInfo?)? = nil,
        deleteAccountRequest: (@Sendable () async throws -> DeleteAccountResponse)? = nil,
        performSignOut: (@Sendable (SignOutScope) async throws -> Void)? = nil,
        maintenanceChecking: @escaping @Sendable () async throws -> Bool = {
            try await MaintenanceService.shared.checkStatus()
        },
        nowProvider: @escaping @Sendable () -> Date = { Date() },
        foregroundUnlockTimeout: Duration = AppConfiguration.foregroundUnlockTimeout
    ) {
        self.init(dependencies: AppStateDependencies(
            authService: authService,
            clientKeyManager: clientKeyManager,
            keychainManager: keychainManager,
            encryptionAPI: encryptionAPI,
            postAuthResolver: postAuthResolver,
            biometricService: biometricService,
            biometricPreferenceStore: biometricPreferenceStore,
            biometricCapability: biometricCapability,
            biometricAuthenticate: biometricAuthenticate,
            storeBiometricKey: storeBiometricKey,
            resolveBiometricKey: resolveBiometricKey,
            validateBiometricKey: validateBiometricKey,
            biometricOptOutStore: biometricOptOutStore,
            setupRecoveryKey: setupRecoveryKey,
            validateRegularSession: validateRegularSession,
            deleteAccountRequest: deleteAccountRequest,
            performSignOut: performSignOut,
            maintenanceChecking: maintenanceChecking,
            nowProvider: nowProvider,
            foregroundUnlockTimeout: foregroundUnlockTimeout
        ))
    }

    // MARK: - Default Closure Factories

    private static func defaultValidateRegularSession(
        _ authService: AuthService
    ) -> @Sendable () async throws -> UserInfo? {
        {
            // Rethrow transport failures so cold-start and foreground paths treat an
            // offline refresh as "retry later", never as session loss. Swallowing these
            // failures would force a destructive logout after a flaky post-expiry refresh.
            try await authService.validateSession()
        }
    }

    private static func makePostAuthResolver(
        _ deps: AppStateDependencies
    ) -> any PostAuthResolving {
        deps.postAuthResolver
            ?? PostAuthResolver(
                vaultStatusProvider: deps.encryptionAPI,
                sessionRefresher: deps.authService,
                clientKeyResolver: deps.clientKeyManager
            )
    }

    private static func makeDeleteAccountRequest(
        _ deps: AppStateDependencies
    ) -> @Sendable () async throws -> DeleteAccountResponse {
        deps.deleteAccountRequest
            ?? { [authService = deps.authService] in
                try await authService.deleteAccount()
            }
    }

    private static func makePerformSignOut(
        _ deps: AppStateDependencies
    ) -> @Sendable (SignOutScope) async throws -> Void {
        deps.performSignOut
            ?? { [authService = deps.authService] scope in
                try await authService.logout(scope: scope)
            }
    }

    // MARK: - Biometric Proxy Methods

    @discardableResult
    func enableBiometric() async -> Bool {
        enrollmentPolicy.clearUserExplicitlyDisabled()
        return await biometric.enable(source: .manual, reason: "account_settings")
    }

    func disableBiometric() async {
        enrollmentPolicy.markUserExplicitlyDisabled()
        await biometric.disable()
    }

    func attemptBiometricUnlock() async -> Bool {
        await biometric.attemptUnlock()
    }

    // MARK: - Debug

    func authDebug(_ code: String, _ message: String) {
        #if DEBUG
        Logger.auth.debug("[\(code, privacy: .public)] \(message, privacy: .public)")
        #endif
    }
}

// MARK: - Tab

enum Tab: String, CaseIterable, Identifiable {
    case currentMonth = "current-month", budgets = "budgets"
    case savingsGoals = "savings-goals", netWorth = "net-worth", templates = "templates"

    var id: String { rawValue }

    var title: String {
        switch self {
        case .currentMonth: AppLocale.string("Accueil")
        case .budgets: AppLocale.string("Budgets")
        case .savingsGoals: AppLocale.string("Objectifs")
        case .netWorth: AppLocale.string("Patrimoine")
        case .templates: AppLocale.string("Modèles")
        }
    }

    var icon: String {
        switch self {
        case .currentMonth: "house"
        case .budgets: "calendar"
        case .savingsGoals: "target"
        case .netWorth: "building.columns"
        case .templates: "doc.text"
        }
    }
}

// MARK: - Pending Onboarding User

/// A user mid-onboarding whose session needs to resume after a cold start
/// or provider-aware redirect. The case determines recovery behavior:
/// `.social` starts fresh (clearStorage); `.email` restores the persisted draft.
enum PendingOnboardingUser: Equatable, Sendable {
    case email(UserInfo)
    case social(UserInfo)

    /// Analytics label for the `onboarding_resumed` method property.
    enum ResumeMethod: String {
        case email
        case social
    }

    var user: UserInfo {
        switch self {
        case .email(let user), .social(let user):
            return user
        }
    }

    var resumeMethod: ResumeMethod {
        switch self {
        case .email: return .email
        case .social: return .social
        }
    }
}
