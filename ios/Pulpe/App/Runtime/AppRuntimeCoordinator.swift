import OSLog
import SwiftUI

struct SceneBackgroundReturnTracker {
    private var hasEnteredBackground = false

    mutating func consumeReturn(to phase: ScenePhase) -> Bool {
        if phase == .background {
            hasEnteredBackground = true
            return false
        }
        guard phase == .active, hasEnteredBackground else { return false }
        hasEnteredBackground = false
        return true
    }
}

/// Coordinates runtime orchestration (scene phase, privacy shield, store refresh, widget sync)
/// so that RootView remains purely declarative.
@Observable @MainActor
final class AppRuntimeCoordinator {
    private(set) var privacyShieldActive = false

    private let appState: AppState
    private let currentMonthStore: CurrentMonthStore
    private let budgetListStore: BudgetListStore
    private let dashboardStore: DashboardStore
    private let onAppOpened: @MainActor () -> Void
    private var foregroundTask: Task<Void, Never>?
    @ObservationIgnored private var hasRequestedVisibleStartup = false
    private var backgroundReturnTracker = SceneBackgroundReturnTracker()

    init(
        appState: AppState,
        currentMonthStore: CurrentMonthStore,
        budgetListStore: BudgetListStore,
        dashboardStore: DashboardStore,
        onAppOpened: @escaping @MainActor () -> Void = {}
    ) {
        self.appState = appState
        self.currentMonthStore = currentMonthStore
        self.budgetListStore = budgetListStore
        self.dashboardStore = dashboardStore
        self.onAppOpened = onAppOpened
    }

    /// UI authentication must wait for an interactive scene. Background refresh has
    /// its own entry point and must never consume this process-lifetime gate.
    func consumeVisibleStartup(for scenePhase: ScenePhase) -> Bool {
        guard scenePhase == .active, !hasRequestedVisibleStartup else { return false }
        hasRequestedVisibleStartup = true
        Logger.auth.info("[AUTH_UI_START_ACTIVE] visible startup accepted")
        AnalyticsService.captureAuthSessionDiagnostic(
            source: "ui_startup",
            outcome: "started_active"
        )
        // The first interactive activation is the open: a launch straight into `.active`
        // never reaches `handleScenePhaseChange`, onChange skips the initial value.
        trackAppOpened()
        return true
    }

    private func trackAppOpened() {
        AnalyticsService.shared.capture(.appOpened)
        onAppOpened()
    }

    func recordInitialStartupDeferral(for scenePhase: ScenePhase) {
        let outcome: String
        switch scenePhase {
        case .background:
            outcome = "deferred_background"
        case .inactive:
            outcome = "deferred_inactive"
        case .active:
            return
        @unknown default:
            outcome = "deferred_inactive"
        }
        Logger.auth.info("[AUTH_UI_START_DEFERRED] \(outcome, privacy: .public)")
        AnalyticsService.captureAuthSessionDiagnostic(source: "ui_startup", outcome: outcome)
    }

    func handleScenePhaseChange(from oldPhase: ScenePhase, to newPhase: ScenePhase) {
        let isBackgroundReturn = backgroundReturnTracker.consumeReturn(to: newPhase)
        #if DEBUG
        let oldDesc = String(describing: oldPhase)
        let newDesc = String(describing: newPhase)
        let authDesc = String(describing: self.appState.authState)
        Logger.auth.debug(
            "[AUTH_SCENE] \(oldDesc, privacy: .public) → \(newDesc, privacy: .public) \(authDesc, privacy: .public)"
        )
        #endif
        // Activate shield only when truly entering background (not on notification/control center)
        if newPhase == .background, oldPhase != .background {
            activatePrivacyShieldIfNeeded()
        }
        if newPhase == .active {
            withAnimation(.easeInOut(duration: DesignTokens.Animation.quickSnap)) {
                privacyShieldActive = false
            }
            // Warm returns from background; the cold open is tracked by `consumeVisibleStartup`.
            // An `.inactive` bounce (Control Center, a system prompt) is not an open.
            if isBackgroundReturn { trackAppOpened() }
        }

        if newPhase == .background {
            handleEnterBackground()
        }

        if newPhase == .active, oldPhase != .active {
            handleBecomeActive()
        }
    }

    private func activatePrivacyShieldIfNeeded() {
        let isSecured = appState.authState == .authenticated
            || appState.authState == .needsPinEntry
        if isSecured {
            privacyShieldActive = true
            #if DEBUG
            Logger.auth.debug("[AUTH_SCENE] privacy shield activated (secured=\(isSecured))")
            #endif
        }
    }

    private func handleEnterBackground() {
        AnalyticsService.shared.flush()
        appState.handleEnterBackground()
        if appState.authState == .authenticated {
            Task {
                do {
                    try await BackgroundTaskService.shared.refreshWidgetData()
                } catch {
                    Logger.sync.error("AppRuntimeCoordinator: widget refresh failed - \(error)")
                }
            }
            BackgroundTaskService.shared.scheduleWidgetRefresh()
        }
    }

    private func handleBecomeActive() {
        appState.prepareForForeground()
        foregroundTask?.cancel()
        foregroundTask = Task {
            await appState.handleEnterForeground()
            #if DEBUG
            let fgAuth = String(describing: self.appState.authState)
            let refreshing = self.appState.authState == .authenticated
            Logger.auth.debug(
                "[AUTH_SCENE] foreground handled, auth=\(fgAuth, privacy: .public) refreshing=\(refreshing)"
            )
            #endif
            if appState.authState == .authenticated {
                async let r1: Void = currentMonthStore.loadIfNeeded()
                async let r2: Void = budgetListStore.loadIfNeeded()
                async let r3: Void = dashboardStore.loadIfNeeded()
                _ = await (r1, r2, r3)
            }
        }
    }

    var shouldShowPrivacyShield: Bool {
        privacyShieldActive || appState.isRestoringSession
    }
}
