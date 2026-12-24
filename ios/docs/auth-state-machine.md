# Auth State Machine

Documents the authentication state machine in `AppState.swift` and its supporting components.

## Component Ownership Map

Auth logic is distributed across specialized coordinators following SRP (Single Responsibility Principle).
AppState remains the `@Observable @MainActor` facade that views interact with.

### AppState (Facade)
- **Owns**: `authState`, `currentUser`, navigation state (`budgetPath`, `templatePath`, `selectedTab`), maintenance state, `hasReturningUser`
- **Role**: Public API for views (`start()`, `retryStartup()`, `send(_:)`, `logout(...)`), delegates to coordinators, maps results to state transitions
- **File**: `App/AppState.swift`
- **Extensions**: `AppState+Auth.swift`, `AppState+Bootstrap.swift`, `AppState+Maintenance.swift`, `AppState+Recovery.swift`, `AppState+SessionReset.swift`, `AppState+FlowState.swift`

### AppRoute & AppFlowEvent
- **`AppRoute`**: the screen the root view shows, derived from the state by `AppState.currentRoute` (maintenance first, then network error, then `authState`)
- **`AppFlowEvent`**: what a screen or a server answer reports to `AppState.send(_:)`
- **Files**: `App/Core/AppRoute.swift`, `App/Core/AppFlowEvent.swift`, `App/AppState+FlowState.swift`

### AppFlowEventQueue (@MainActor)
- **Owns**: Serialized FIFO processing of async events
- **Purpose**: Prevents race conditions when multiple events fire in quick succession (e.g., logout during recovery)
- **Key method**: `enqueue(_:)`
- **File**: `App/Core/AppFlowEventQueue.swift`

### DeepLinkHandler (@MainActor)
- **Owns**: Pending deep link state
- **Purpose**: A reset password link waits while `authState` is `.loading`, opens when `.unauthenticated`, and is dropped otherwise
- **Key types**: `DeepLinkDestination`, `ResetPasswordProcessResult`
- **Files**: `App/Navigation/DeepLinkHandler.swift`, `App/Navigation/DeepLinkDestination.swift`

### StartupCoordinator (Actor)
- **Owns**: Single-flight auth resolution (a second `start` cancels the first), startup timeout
- **Purpose**: Prevents race conditions during cold-start authentication
- **Key method**: `start(context:)`
- **Timeout**: 30 seconds default (`defaultTimeout`), configurable via init for testing
- **Returns**: `StartupResult` enum (`.authenticated`, `.unauthenticated`, `.maintenance`, `.networkError`, `.biometricSessionExpired`, `.timeout`, `.cancelled`)
- **File**: `App/Auth/StartupCoordinator.swift`
- **Status**: Active runtime path for `AppState.checkAuthState()`.

### RecoveryFlowCoordinator (`@Observable`)
- **Owns**: `RecoveryFlowState` state machine, `pendingRecoveryConsent`, computed UI bindings (`isRecoveryConsentVisible`, `isRecoveryKeySheetVisible`, `recoveryKeyForPresentation`)
- **Called by**: AppState recovery methods (`acceptRecoveryKeyRepairConsent`, `declineRecoveryKeyRepairConsent`, `completePostAuthRecoveryKeyPresentation`), `resolvePostAuth`, `completePinEntry`
- **Key methods**: `showConsentPromptIfPending()`, `acceptConsent()`, `declineConsent()`, `completePresentationDismissal()`, `reset()`
- **Operation ID**: `acceptConsent()` uses a UUID-based `currentOperationId` to invalidate stale callbacks. If `reset()` or `declineConsent()` is called during the async `setupRecoveryKey()`, the returning closure checks the ID and no-ops.
- **File**: `App/Auth/RecoveryFlowCoordinator.swift`

### OnboardingBootstrapper
- **Owns**: `pendingOnboardingData`, template + budget creation from onboarding data
- **Called by**: `AppState.completePinSetup()`, `AppState.completeOnboarding()`
- **Key methods**: `setPendingData(_:)`, `clearPendingData()`, `bootstrapIfNeeded()`
- **File**: `App/Auth/OnboardingBootstrapper.swift`

### SessionLifecycleCoordinator
- **Owns**: Cold start biometric/regular session validation, background lock state (`backgroundDate`), foreground session restoration (`isRestoringSession`)
- **Called by**: `AppState.checkAuthState()`, `AppState.handleEnterBackground()`, `AppState.handleEnterForeground()`, `AppState.loginWithBiometric()`
- **Key methods**: `attemptBiometricSessionValidation()`, `attemptRegularSessionValidation()`, `handleEnterBackground()`, `handleEnterForeground(authState:)`
- **Returns**: Typed result enums (`ColdStartResult`, `ForegroundResult`) for AppState to map into state transitions
- **File**: `App/Auth/SessionLifecycleCoordinator.swift`

### AppRuntimeCoordinator (`@Observable @MainActor`)
- **Owns**: Scene phase handling, privacy shield, foreground store refresh, widget sync
- **Purpose**: Extracts runtime orchestration from RootView so it stays purely declarative
- **Key methods**: `handleScenePhaseChange(from:to:)`, `shouldShowPrivacyShield`
- **File**: `App/Runtime/AppRuntimeCoordinator.swift`

### SessionDataResetting (Protocol)
- **Owns**: Atomic reset of feature stores during session teardown
- **Purpose**: Makes `resetSession()` transactional — stores reset inside AppState, not reactively from the view
- **Production impl**: `LiveSessionDataResetter` (resets `CurrentMonthStore`, `BudgetListStore`, `DashboardStore`)
- **File**: `App/SessionDataResetting.swift`
- **Injected**: Set on `AppState.sessionDataResetter` in `PulpeApp.init()` after store creation

### AppStateDependencies (Struct)
- **Role**: Groups all injected services/closures for AppState construction, provides `.default` factory for production use
- **File**: `App/AppStateDependencies.swift`

## Event Dispatch System

`AppState.send(_:)` applies three events at once and queues the others:

- `.recoveryInitiated` and `.recoveryCancelled`: `startRecovery()`, `cancelRecovery()`
- `.maintenanceDetected` (a 503 answer): shows the maintenance screen from any authentication screen, and does nothing on the main screen, so a 503 mid-session never ejects the user
- every other event goes through `AppFlowEventQueue`, one at a time, in order (`handleAsyncEvent(_:)`)

### Race Condition Prevention
Before the event queue, concurrent events could cause state inconsistencies:
```
// BEFORE (fire-and-forget Tasks)
Task { await handleAsyncEvent(.logoutRequested) }  // starts logout
Task { await handleAsyncEvent(.recoveryCompleted) }  // starts recovery completion
// Both run concurrently → undefined final state
```

With the event queue:
```
// AFTER (serialized queue)
eventQueue.enqueue(.logoutRequested)    // queued first
eventQueue.enqueue(.recoveryCompleted)  // queued second, waits for logout
// Logout completes, then recovery completes → deterministic final state
```

## Startup Timeout

The `StartupCoordinator` enforces a 30-second timeout on cold-start authentication to prevent the app from hanging indefinitely on network issues.

### Timeout Flow
```
start(context:)
    │
    ├─▶ TaskGroup races startup vs timeout
    │       ├─▶ startupTask (maintenance check + session validation)
    │       └─▶ timeout task (30s sleep, returns .timeout)
    │
    ├─▶ First result wins
    │       └─▶ .timeout → cancels startup, returns .timeout
    │       └─▶ other → returns that result
    │
    └─▶ AppState.applyStartupResult(.timeout)
            └─▶ isNetworkUnavailable = true
            └─▶ biometricError = "Le chargement a pris trop de temps, réessaie"
```

### User Experience
When timeout occurs:
1. User sees network error screen with retry button
2. User can tap "Réessayer" to trigger `retryStartup()`
3. Startup coordinator runs again with fresh timeout

### Testing
Timeout is configurable via `StartupCoordinator.init(timeout:)`:
```swift
let coordinator = StartupCoordinator(timeout: .milliseconds(100))  // Fast timeout for tests
```

## AuthStatus Transitions

`AuthStatus` is the primary navigation state. Views switch their root content based on this value.

```
loading
  └─▶ unauthenticated         (no session found, or session expired)
  └─▶ needsPinSetup           (first login, no PIN established)
  └─▶ needsPinEntry           (returning user, PIN required)
  └─▶ authenticated           (session active, dashboard shown)

unauthenticated
  └─▶ loading                 (app restart / checkAuthState)
  └─▶ needsPinSetup           (after email/password login, first time)
  └─▶ needsPinEntry           (after email/password login, returning user)
  └─▶ authenticated           (after biometric login, via resolvePostAuth(.authenticated) → enterAuthenticated(.directAuthenticated))

needsPinSetup
  └─▶ authenticated           (via enterAuthenticated(.pinSetup))

needsPinEntry
  └─▶ needsPinRecovery        (user taps "PIN oublié ?")
  └─▶ authenticated           (via enterAuthenticated(.pinEntry))

needsPinRecovery
  └─▶ needsPinEntry           (user cancels recovery)
  └─▶ authenticated           (via enterAuthenticated(.pinRecovery))

authenticated
  └─▶ unauthenticated         (logout)
  └─▶ loading                 (session expiry / maintenance)
```

### Strict precondition guards

Each transition method requires the exact source state before proceeding. If the current state does not match, the call is a silent no-op (returns immediately):

| Method | Required `authState` |
|--------|---------------------|
| `completePinSetup()` | `.needsPinSetup` |
| `completePinEntry()` | `.needsPinEntry` |
| `completeRecovery()` | `.needsPinRecovery` |

This prevents stale or duplicate calls from triggering unexpected transitions.

### Entry points into `authenticated`

All transitions into `authenticated` go through `enterAuthenticated(context:)`:
1. Calls `transitionToAuthenticated()` — sets `authState = .authenticated`, syncs biometric credentials
2. Runs the enrollment pipeline: proposes Face ID when nothing below blocks it

## AuthCompletionContext

Each call site that transitions to `authenticated` passes a typed context. This context is used for:
- Debug logging (written to `Logger.auth`)
- Passing a `reason` string to `BiometricManager.enable(source:reason:)`

| Case | Raw value | Trigger |
|------|-----------|---------|
| `.pinSetup` | `pin_setup` | User completes first-time PIN setup |
| `.pinEntry` | `pin_entry` | User enters correct PIN at login |
| `.pinRecovery` | `pin_recovery` | User completes PIN recovery flow |
| `.recoveryKeyConflict` | `recovery_key_conflict` | Recovery key conflict resolved |
| `.recoveryKeyError` | `recovery_key_error` | Recovery key error dismissed |
| `.recoveryKeyDeclined` | `recovery_key_declined` | User declines recovery key consent |
| `.recoveryKeyPresented` | `recovery_key_presented` | User acknowledges recovery key presentation |
| `.directAuthenticated` | `direct_authenticated` | `resolvePostAuth` routes directly to authenticated (no PIN/recovery flow) |

### `allowsAutomaticEnrollment` property

Each context declares whether it is eligible to trigger the automatic Face ID enrollment prompt:

| Case | `allowsAutomaticEnrollment` |
|------|---------------------------|
| `.pinSetup` | `true` |
| `.pinEntry` | `true` |
| `.pinRecovery` | `true` |
| `.recoveryKeyConflict` | `true` |
| `.recoveryKeyError` | `true` |
| `.recoveryKeyDeclined` | `true` |
| `.recoveryKeyPresented` | `true` |
| `.directAuthenticated` | `false` |

Only `.directAuthenticated` returns `false`, blocking automatic enrollment for the direct biometric login path (where the user just authenticated via Face ID, so prompting again would be redundant).

## RecoveryFlowState

`RecoveryFlowState` tracks the recovery key modal pipeline as a single enum, replacing four boolean properties.

```
idle
  └─▶ consentPrompt           (user has a recovery key conflict that needs consent)
       └─▶ generatingKey      (user accepted consent, key is being generated)
            └─▶ presentingKey(String)  (key ready, sheet shown)
                 └─▶ idle     (user dismissed the sheet)
       └─▶ idle               (user declined consent — enterAuthenticated(.recoveryKeyDeclined))
```

`isModalActive` returns `true` for `consentPrompt`, `generatingKey`, and `presentingKey`. The enrollment pipeline uses this to skip the Face ID prompt while any recovery modal is visible.

### Computed bindings on AppState

Views use these computed `Bool` bindings on AppState, which delegate to `RecoveryFlowCoordinator`:

| Property | Reads (via coordinator) | Writes |
|----------|-------------------------|--------|
| `isRecoveryConsentVisible` | `recoveryFlowCoordinator.isRecoveryConsentVisible` | `false` → `recoveryFlowCoordinator.setIdle()` |
| `isRecoveryKeySheetVisible` | `recoveryFlowCoordinator.isRecoveryKeySheetVisible` | `false` → `recoveryFlowCoordinator.setIdle()` |
| `recoveryKeyForPresentation` | `recoveryFlowCoordinator.recoveryKeyForPresentation` | read-only |

### `pendingRecoveryConsent`

A private boolean on `RecoveryFlowCoordinator` used to defer the consent alert until PIN entry succeeds.

Flow:
1. `resolvePostAuth` receives `.needsPinEntry(needsRecoveryKeyConsent: true)` → calls `recoveryFlowCoordinator.setPendingConsent(true)` (does NOT set `recoveryFlowState` yet)
2. `completePinEntry()` is called by the view after the user enters the correct PIN
3. `completePinEntry()` calls `recoveryFlowCoordinator.showConsentPromptIfPending()` — if pending, the coordinator sets `recoveryFlowState = .consentPrompt` and returns `true`, causing AppState to return early (skipping `enterAuthenticated`)
4. The consent alert is now visible; auto-enrollment is deferred because `recoveryFlowCoordinator.isModalActive == true`
5. When the user responds to the alert, `declineRecoveryKeyRepairConsent()` or `acceptRecoveryKeyRepairConsent()` calls `enterAuthenticated` to complete the transition

## Automatic Face ID enrollment

`runEnrollmentPipeline(context:hasActiveModal:)` proposes Face ID after `enterAuthenticated(context:)`. No prompt when:

1. The context is not eligible (`allowsAutomaticEnrollment` is `false`)
2. The user turned Face ID off: `BiometricAutomaticEnrollmentPolicy.userExplicitlyDisabled`, persisted under `pulpe-biometric-user-explicitly-disabled` until they turn it back on or another account signs in
3. A recovery modal is visible (`hasActiveModal`)

`BiometricManager.enable(source:reason:)` then refuses a device without Face ID / Touch ID, a Face ID already on, and a second prompt while one is on screen. A user who dismisses the prompt sees it again at the next PIN.

## enterAuthenticated pipeline

```
completePinEntry()                          ← AppState (delegates to RecoveryFlowCoordinator for consent check)
completeRecovery()                          ← AppState
declineRecoveryKeyRepairConsent()           ← AppState (delegates to RecoveryFlowCoordinator)
completePostAuthRecoveryKeyPresentation()   ← AppState (delegates to RecoveryFlowCoordinator)
resolvePostAuth(.authenticated)             ← AppState
... (all auth completion paths)
        │
        ▼
enterAuthenticated(context: AuthCompletionContext)
        │
        ├─▶ transitionToAuthenticated()
        │       authState = .authenticated
        │       biometric.syncAfterAuth()
        │
        └─▶ runEnrollmentPipeline(context:hasActiveModal:)
                biometric.enable(source: .automatic, reason: context.reason)
```
