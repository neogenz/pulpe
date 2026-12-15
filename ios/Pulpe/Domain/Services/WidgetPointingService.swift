import Foundation
import WidgetKit

extension Notification.Name {
    static let widgetItemPointed = Notification.Name("widgetItemPointed")
}

/// Points a line on the server for the widget, then patches the cached list instead of
/// reloading the whole budget.
struct WidgetPointingService: Sendable {
    private let budgetLines: any BudgetLineServicing
    private let transactions: any TransactionServicing
    private let coordinator: WidgetDataCoordinator
    private let hasAccess: @Sendable () async -> Bool
    private let reloadWidget: @Sendable (String) -> Void
    private let notificationCenter: NotificationCenter

    init(
        budgetLines: any BudgetLineServicing = BudgetLineService.shared,
        transactions: any TransactionServicing = TransactionService.shared,
        coordinator: WidgetDataCoordinator = WidgetDataCoordinator(),
        hasAccess: @escaping @Sendable () async -> Bool = Self.hasSessionAndClientKey,
        reloadWidget: @escaping @Sendable (String) -> Void = { WidgetCenter.shared.reloadTimelines(ofKind: $0) },
        notificationCenter: NotificationCenter = .default
    ) {
        self.budgetLines = budgetLines
        self.transactions = transactions
        self.coordinator = coordinator
        self.hasAccess = hasAccess
        self.reloadWidget = reloadWidget
        self.notificationCenter = notificationCenter
    }

    /// The client key is cleared at every visible cold start and only comes back after the PIN or
    /// Face ID, so without it the API would answer with a stale-key error.
    static let hasSessionAndClientKey: @Sendable () async -> Bool = {
        guard await AuthService.shared.hasPersistedSession() else { return false }
        return await ClientKeyManager.shared.resolveClientKey() != nil
    }

    /// `checked` is the state the tap asks for, so a stale widget never undoes a line pointed elsewhere.
    func point(id: String, origin: WidgetToPointItem.Origin, checked: Bool) async throws {
        guard await hasAccess(),
              let cache = coordinator.load(),
              cache.toPoint.contains(where: { $0.id == id && $0.origin == origin })
        else { return }

        var isChecked = try await toggle(id: id, origin: origin)
        // The server only toggles: a line already pointed on the web before the widget caught up
        // comes back unpointed, so a second call puts back what the tap meant.
        if isChecked != checked { isChecked = try await toggle(id: id, origin: origin) }

        // Reloaded after the server call: a sync that landed meanwhile must not be overwritten.
        guard let latest = coordinator.load() else { return }
        coordinator.save(latest.settingPointed(id: id, isChecked: isChecked))
        reloadWidget("CurrentMonthWidget")
        // The observers touch main-actor stores, and an intent runs off the main thread.
        await MainActor.run { notificationCenter.post(name: .widgetItemPointed, object: nil) }
    }

    private func toggle(id: String, origin: WidgetToPointItem.Origin) async throws -> Bool {
        switch origin {
        case .forecast: return try await budgetLines.toggleCheck(id: id).isChecked
        case .movement: return try await transactions.toggleCheck(id: id).isChecked
        }
    }
}
