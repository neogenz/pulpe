import Foundation
import WidgetKit

struct CurrentMonthEntry: TimelineEntry, Sendable {
    let date: Date
    let available: Decimal
    let monthName: String
    /// 1...12, `nil` when the entry has no month (empty, or built before the cache carried it).
    let month: Int?
    let budgetId: String?
    let hasData: Bool
    let currency: SupportedCurrency
    let toPoint: [WidgetToPointItem]
    let toPointCount: Int

    init(
        date: Date,
        available: Decimal,
        monthName: String,
        month: Int? = nil,
        budgetId: String?,
        hasData: Bool,
        currency: SupportedCurrency = .chf,
        toPoint: [WidgetToPointItem] = [],
        toPointCount: Int = 0
    ) {
        self.date = date
        self.available = available
        self.monthName = monthName
        self.month = month
        self.budgetId = budgetId
        self.hasData = hasData
        self.currency = currency
        self.toPoint = toPoint
        self.toPointCount = toPointCount
    }

    /// « novembre » for a caption or a sentence, capitalized where the caption stands alone.
    var monthInText: String {
        month.map { Formatters.monthNameInText(for: $0) } ?? monthName
    }

    static var preview: CurrentMonthEntry {
        CurrentMonthEntry(
            date: Date(),
            available: 3_675.02,
            monthName: currentMonthName,
            month: Calendar.current.component(.month, from: Date()),
            budgetId: nil,
            hasData: true,
            toPoint: [
                WidgetToPointItem(
                    id: "preview-rent", origin: .forecast, name: "Loyer", amount: 1_200,
                    kind: .expense, expectedDay: 25, isChecked: false
                ),
                WidgetToPointItem(
                    id: "preview-insurance", origin: .forecast, name: "Assurance habitation", amount: 38.5,
                    kind: .expense, expectedDay: nil, isChecked: true
                ),
                WidgetToPointItem(
                    id: "preview-groceries", origin: .forecast, name: "Courses", amount: 420,
                    kind: .expense, expectedDay: nil, isChecked: false
                ),
                WidgetToPointItem(
                    id: "preview-power", origin: .forecast, name: "Électricité", amount: 95,
                    kind: .expense, expectedDay: 12, isChecked: false
                ),
                WidgetToPointItem(
                    id: "preview-internet", origin: .forecast, name: "Internet", amount: 49.9,
                    kind: .expense, expectedDay: nil, isChecked: false
                )
            ],
            toPointCount: 22
        )
    }

    private static var currentMonthName: String {
        Formatters.monthYear.string(from: Date()).capitalized
    }

    static var empty: CurrentMonthEntry {
        CurrentMonthEntry(
            date: Date(),
            available: 0,
            monthName: "",
            budgetId: nil,
            hasData: false
        )
    }
}
