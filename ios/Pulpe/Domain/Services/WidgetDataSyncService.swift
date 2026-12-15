import Foundation
import OSLog
import WidgetKit

actor WidgetDataSyncService {
    static let shared = WidgetDataSyncService()

    private static let currentMonthWidgetKind = "CurrentMonthWidget"
    private static let yearOverviewWidgetKind = "YearOverviewWidget"

    private let coordinator = WidgetDataCoordinator()
    private let budgetService: BudgetService
    private let userSettingsService: any UserSettingsServicing

    init(
        budgetService: BudgetService = .shared,
        userSettingsService: any UserSettingsServicing = UserSettingsService.shared
    ) {
        self.budgetService = budgetService
        self.userSettingsService = userSettingsService
    }

    /// Returns `(payDay, currency)` for a widget sync — explicit caller args win; any missing
    /// value is filled from a single `getSettingsWithDefaults` call (defaulting to `nil` payDay /
    /// `.chf` currency if the settings fetch blips). No settings call when both args are already set.
    func resolveSettings(
        payDayOfMonth: Int?,
        currency: SupportedCurrency?
    ) async -> (payDayOfMonth: Int?, currency: SupportedCurrency) {
        if let payDayOfMonth, let currency {
            return (payDayOfMonth, currency)
        }
        let (fetchedPayDay, fetchedCurrency) = await userSettingsService.getSettingsWithDefaults(context: "syncAll")
        return (payDayOfMonth ?? fetchedPayDay, currency ?? fetchedCurrency)
    }

    /// Centralized widget sync. Callers that already hold a fresh `payDayOfMonth`/`currency`
    /// (e.g. right after `updateCurrency`) can pass them to skip a redundant GET /users/settings.
    func syncAll(payDayOfMonth: Int? = nil, currency: SupportedCurrency? = nil) async {
        let resolved = await resolveSettings(payDayOfMonth: payDayOfMonth, currency: currency)
        let resolvedPayDay = resolved.payDayOfMonth
        let resolvedCurrency = resolved.currency

        // Fetch current month details first; preserve them on year-export failure
        // so a transient `exportAllBudgets` error doesn't blank the current-month widget.
        var currentDetails: BudgetDetails?
        if let currentBudget = try? await budgetService.getCurrentMonthBudget(payDayOfMonth: resolvedPayDay) {
            currentDetails = try? await budgetService.getBudgetWithDetails(id: currentBudget.id)
        }

        do {
            let exportData = try await budgetService.exportAllBudgets()
            await sync(
                budgetsWithDetails: exportData.budgets,
                currentBudgetDetails: currentDetails,
                payDayOfMonth: resolvedPayDay,
                currency: resolvedCurrency
            )
        } catch {
            Logger.sync.error("syncAll failed - \(error)")
            await sync(
                budgetsWithDetails: [],
                currentBudgetDetails: currentDetails,
                payDayOfMonth: resolvedPayDay,
                currency: resolvedCurrency
            )
        }
    }

    func sync(
        budgetsWithDetails: [BudgetWithDetails],
        currentBudgetDetails: BudgetDetails?,
        payDayOfMonth: Int?,
        currency: SupportedCurrency
    ) async {
        await refreshWeeklyRecaps(
            budgetsWithDetails: budgetsWithDetails,
            currentBudgetDetails: currentBudgetDetails,
            payDayOfMonth: payDayOfMonth,
            currency: currency
        )

        let calendar = Calendar.current
        var currentMonthData: BudgetWidgetData?

        if let details = currentBudgetDetails {
            let metrics = BudgetFormulas.calculateAllMetrics(
                budgetLines: details.budgetLines,
                transactions: details.transactions,
                rollover: details.budget.rollover.orZero
            )

            var components = DateComponents()
            components.month = details.budget.month
            components.year = details.budget.year
            components.day = 1
            let shortMonthName = calendar.date(from: components)
                .map { Formatters.shortMonth.string(from: $0).capitalized } ?? "\(details.budget.month)"

            currentMonthData = BudgetWidgetData(
                id: details.budget.id,
                month: details.budget.month,
                year: details.budget.year,
                available: metrics.remaining,
                monthName: details.budget.monthYear,
                shortMonthName: shortMonthName,
                isCurrentMonth: details.budget.isCurrentPeriod(payDayOfMonth: payDayOfMonth)
            )
        }

        let now = Date()
        let toPoint = currentBudgetDetails.map {
            Self.toPoint(details: $0, payDayOfMonth: payDayOfMonth, now: now)
        }

        let cache = WidgetDataCache(
            currentMonth: currentMonthData,
            upcomingMonths: Self.upcomingMonths(from: budgetsWithDetails, now: now, payDayOfMonth: payDayOfMonth),
            lastUpdated: now,
            currency: currency,
            payDayOfMonth: payDayOfMonth,
            toPoint: toPoint?.items ?? [],
            toPointCount: toPoint?.count ?? 0
        )

        let didSave = coordinator.save(cache)

        guard didSave else {
            Logger.sync.warning("WidgetDataSyncService: failed to save widget cache")
            return
        }

        WidgetCenter.shared.reloadTimelines(ofKind: Self.currentMonthWidgetKind)
        WidgetCenter.shared.reloadTimelines(ofKind: Self.yearOverviewWidgetKind)
    }

    /// Every path that refreshes the widget (backgrounding, mutations, BGAppRefresh) holds a
    /// fresh budget snapshot, so the Monday recap re-freezes its figures from it. No current
    /// budget = a failed or empty read: keep the pending recaps rather than silence them over
    /// a network blip. Disabled = cancel, so a schedule that raced the toggle is undone too.
    private func refreshWeeklyRecaps(
        budgetsWithDetails: [BudgetWithDetails],
        currentBudgetDetails: BudgetDetails?,
        payDayOfMonth: Int?,
        currency: SupportedCurrency
    ) async {
        guard ReminderPreferences().weeklyRecapEnabled else {
            await NotificationScheduler.shared.cancelWeeklyRecaps()
            return
        }
        guard let currentBudgetDetails else { return }
        await NotificationScheduler.shared.scheduleWeeklyRecaps(
            // The export already holds the current budget; without it, past weeks and
            // habits only see the current period.
            transactions: budgetsWithDetails.isEmpty
                ? currentBudgetDetails.transactions
                : budgetsWithDetails.flatMap(\.transactions),
            current: currentBudgetDetails,
            payDayOfMonth: payDayOfMonth,
            currency: currency
        )
    }

    private static let maxToPointItems = 5

    /// The month in progress then the 11 after it, across the year change.
    nonisolated static func upcomingMonths(
        from budgets: [BudgetWithDetails],
        now: Date,
        payDayOfMonth: Int?
    ) -> [BudgetWidgetData] {
        let calendar = Calendar.current
        let start = BudgetPeriodCalculator.periodForDate(now, payDayOfMonth: payDayOfMonth)
        return (0..<12).map { offset in
            let index = start.month - 1 + offset
            let month = index % 12 + 1
            let year = start.year + index / 12
            let budget = budgets.first { $0.month == month && $0.year == year }

            let date = calendar.date(from: DateComponents(year: year, month: month, day: 1))
            let monthName = date.map { Formatters.monthYear.string(from: $0).capitalized } ?? "\(month)/\(year)"
            let shortMonthName = date.map { Formatters.shortMonth.string(from: $0).capitalized } ?? "\(month)"

            return BudgetWidgetData(
                id: budget?.id ?? "no-budget-\(month)-\(year)",
                month: month,
                year: year,
                available: budget?.remaining,
                monthName: monthName,
                shortMonthName: shortMonthName,
                isCurrentMonth: offset == 0
            )
        }
    }

    /// The first items to point in the app's own order, and the full count the « À pointer » page shows.
    /// Planned savings withdrawals stay out of the list (the server refuses to point them) but count.
    nonisolated static func toPoint(
        details: BudgetDetails,
        payDayOfMonth: Int?,
        now: Date
    ) -> (items: [WidgetToPointItem], count: Int) {
        let movements = MonthMovements(
            budgetLines: details.budgetLines,
            transactions: details.transactions,
            separated: details.separatedAccounts
        )
        let period = CurrentMonthStore.periodDayProgress(
            month: details.budget.month, year: details.budget.year, payDayOfMonth: payDayOfMonth, now: now
        )
        let checkingDays = details.checkingDays ?? [:]
        let items = CurrentMonthStore.uncheckedItems(
            budgetLines: movements.budgetSide.budgetLines,
            transactions: movements.budgetSide.transactions,
            checkingDays: checkingDays,
            today: period.day
        )
        .compactMap { item -> WidgetToPointItem? in
            switch item {
            case .transaction(let transaction, _):
                return WidgetToPointItem(
                    id: transaction.id, origin: .movement, name: transaction.name,
                    amount: transaction.amount, kind: transaction.kind, expectedDay: nil, isChecked: false
                )
            case .budgetLine(let line, _):
                guard !line.isPlannedSavingsWithdrawal else { return nil }
                return WidgetToPointItem(
                    id: line.id, origin: .forecast, name: line.name, amount: line.amount, kind: line.kind,
                    expectedDay: checkingDays[line.id].map {
                        calendarDay(ofPeriodDay: $0, month: details.budget.month,
                                    year: details.budget.year, payDayOfMonth: payDayOfMonth)
                    },
                    isChecked: false
                )
            }
        }
        return (Array(items.prefix(maxToPointItems)), movements.uncheckedCount)
    }

    /// `checkingDays` counts days from the start of the budget period; the widget shows the day of the month.
    nonisolated private static func calendarDay(
        ofPeriodDay day: Int, month: Int, year: Int, payDayOfMonth: Int?
    ) -> Int {
        let calendar = Calendar.current
        let start = BudgetPeriodCalculator.periodDates(month: month, year: year, payDayOfMonth: payDayOfMonth).startDate
        let date = calendar.date(byAdding: .day, value: day - 1, to: start) ?? start
        return calendar.component(.day, from: date)
    }
}
