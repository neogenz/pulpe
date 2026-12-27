import WidgetKit

// MARK: - Protocol

protocol WidgetSyncing: Sendable {
    func purgeDataOutsidePin()
}

// MARK: - Production Implementation

struct WidgetSyncAdapter: WidgetSyncing {
    /// Clears what the widget sync froze outside the PIN: the app-group snapshot and the
    /// Monday recaps it schedules (`WidgetDataSyncService.refreshWeeklyRecaps`).
    func purgeDataOutsidePin() {
        WidgetDataCoordinator().clear()
        WidgetCenter.shared.reloadAllTimelines()
        Task { await NotificationScheduler.shared.cancelWeeklyRecaps() }
    }
}
