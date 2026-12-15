import Foundation

// MARK: - Deep Link URLs

enum DeepLinks {
    static let addExpense: URL = {
        guard let url = URL(string: "pulpe://add-expense") else {
            fatalError("Invalid hardcoded URL: pulpe://add-expense")
        }
        return url
    }()

    static func budget(id: String) -> URL {
        var components = URLComponents()
        components.scheme = "pulpe"
        components.host = "budget"
        components.queryItems = [URLQueryItem(name: "id", value: id)]
        guard let url = components.url else {
            assertionFailure("DeepLinks: failed to encode budget id: \(id)")
            return addExpense // Safe fallback — opens app without broken navigation
        }
        return url
    }
}

// MARK: - Widget Data Models

struct BudgetWidgetData: Codable, Sendable, Identifiable {
    let id: String
    let month: Int
    let year: Int
    let available: Decimal?
    let monthName: String
    let shortMonthName: String
    let isCurrentMonth: Bool
}

/// A prévision or a movement still to point, as the widget lists it.
struct WidgetToPointItem: Codable, Sendable, Identifiable, Equatable {
    enum Origin: String, Codable, Sendable {
        case forecast
        case movement
    }

    let id: String
    let origin: Origin
    let name: String
    let amount: Decimal
    let kind: TransactionKind
    /// Day of the calendar month the user usually points it, for a prévision with a learned day.
    let expectedDay: Int?
    var isChecked: Bool
}

struct WidgetDataCache: Codable, Sendable {
    let currentMonth: BudgetWidgetData?
    /// The month in progress then the 11 after it, so the list runs across the year change.
    let upcomingMonths: [BudgetWidgetData]
    let lastUpdated: Date
    /// User's active currency. Defaults to `.chf` when an older cache (pre-multi-currency)
    /// is decoded — prevents a force-upgrade flash for existing users.
    let currency: SupportedCurrency
    /// PayDay used to resolve `currentMonth`'s period at sync time. `nil` means calendar-month
    /// budgeting, or an older cache that predates this field (decoded via `decodeIfPresent`).
    let payDayOfMonth: Int?
    /// The first prévisions and movements of the current month still to point, in the app's order.
    var toPoint: [WidgetToPointItem]
    /// Everything left to point this month, the part the list does not show included.
    var toPointCount: Int

    init(
        currentMonth: BudgetWidgetData?,
        upcomingMonths: [BudgetWidgetData],
        lastUpdated: Date,
        currency: SupportedCurrency = .chf,
        payDayOfMonth: Int? = nil,
        toPoint: [WidgetToPointItem] = [],
        toPointCount: Int = 0
    ) {
        self.currentMonth = currentMonth
        self.upcomingMonths = upcomingMonths
        self.lastUpdated = lastUpdated
        self.currency = currency
        self.payDayOfMonth = payDayOfMonth
        self.toPoint = toPoint
        self.toPointCount = toPointCount
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.currentMonth = try container.decodeIfPresent(BudgetWidgetData.self, forKey: .currentMonth)
        // A cache from before the rolling 12 months carried the calendar year under another key:
        // empty until the next sync rewrites it.
        self.upcomingMonths = try container.decodeIfPresent([BudgetWidgetData].self, forKey: .upcomingMonths) ?? []
        self.lastUpdated = try container.decode(Date.self, forKey: .lastUpdated)
        // Older caches (v1) pre-date multi-currency; default to CHF instead of failing decode.
        self.currency = try container.decodeIfPresent(SupportedCurrency.self, forKey: .currency) ?? .chf
        // Older caches pre-date payDay tracking; nil falls back to calendar-month budgeting.
        self.payDayOfMonth = try container.decodeIfPresent(Int.self, forKey: .payDayOfMonth)
        self.toPoint = try container.decodeIfPresent([WidgetToPointItem].self, forKey: .toPoint) ?? []
        self.toPointCount = try container.decodeIfPresent(Int.self, forKey: .toPointCount) ?? 0
    }

    static var empty: WidgetDataCache {
        WidgetDataCache(currentMonth: nil, upcomingMonths: [], lastUpdated: Date())
    }

    var isStale: Bool {
        Date().timeIntervalSince(lastUpdated) > 3600
    }

    /// Whether `currentMonth`'s month/year still matches today's payDay-aware period.
    /// A cache with no `currentMonth` never matches — nothing to serve.
    func currentMonthMatches(_ date: Date) -> Bool {
        guard let currentMonth else { return false }
        let period = BudgetPeriodCalculator.periodForDate(date, payDayOfMonth: payDayOfMonth)
        return currentMonth.month == period.month && currentMonth.year == period.year
    }

    /// The months from today's payDay-aware period on: a cache synced last month drops its past month.
    func upcomingMonths(from date: Date) -> [BudgetWidgetData] {
        let period = BudgetPeriodCalculator.periodForDate(date, payDayOfMonth: payDayOfMonth)
        return upcomingMonths.filter { ($0.year, $0.month) >= (period.year, period.month) }
    }

    /// The cache with one item pointed or unpointed, the count following it; unchanged for an unknown id.
    func settingPointed(id: String, isChecked: Bool) -> WidgetDataCache {
        guard let index = toPoint.firstIndex(where: { $0.id == id }), toPoint[index].isChecked != isChecked
        else { return self }
        var updated = self
        updated.toPoint[index].isChecked = isChecked
        updated.toPointCount = max(0, toPointCount + (isChecked ? -1 : 1))
        return updated
    }
}
