import Foundation
import WidgetKit

struct CurrentMonthProvider: TimelineProvider {
    typealias Entry = CurrentMonthEntry

    private let coordinator = WidgetDataCoordinator()

    func getSnapshot(in context: Context, completion: @escaping (CurrentMonthEntry) -> Void) {
        if context.isPreview {
            completion(.preview)
            return
        }
        completion(loadEntry() ?? .preview)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<CurrentMonthEntry>) -> Void) {
        let entry = loadEntry() ?? .empty
        let nextUpdate = Calendar.current.date(byAdding: .hour, value: 1, to: Date()) ?? Date()
        let timeline = Timeline(entries: [entry], policy: .after(nextUpdate))
        completion(timeline)
    }

    func relevance(of entry: CurrentMonthEntry) -> TimelineEntryRelevance? {
        guard entry.hasData else { return nil }
        return entry.available < 0
            ? TimelineEntryRelevance(score: 1.0)
            : TimelineEntryRelevance(score: 0.5)
    }

    private func loadEntry() -> CurrentMonthEntry? {
        guard let cache = coordinator.load(),
              let currentMonth = cache.currentMonth,
              cache.currentMonthMatches(Date()) else {
            return nil
        }

        return CurrentMonthEntry(
            date: Date(),
            available: currentMonth.available ?? 0,
            monthName: currentMonth.monthName,
            month: currentMonth.month,
            budgetId: currentMonth.id,
            hasData: true,
            currency: cache.currency,
            toPoint: cache.toPoint,
            toPointCount: cache.toPointCount
        )
    }
}
