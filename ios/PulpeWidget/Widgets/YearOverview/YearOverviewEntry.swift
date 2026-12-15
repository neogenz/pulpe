import Foundation
import WidgetKit

struct MonthData: Identifiable, Sendable {
    let id: String
    let month: Int
    let year: Int
    let shortName: String
    let available: Decimal?
    let isCurrentMonth: Bool
    /// A month after the one in progress: without a budget yet, it reads « à créer ».
    var isFuture = false

    /// Returns true if this month has a real budget
    var hasBudget: Bool {
        !id.hasPrefix("no-budget-") && !id.hasPrefix("empty-")
    }
}

struct YearOverviewEntry: TimelineEntry, Sendable {
    let date: Date
    let year: Int
    let months: [MonthData]
    let hasData: Bool
    let currency: SupportedCurrency

    init(
        date: Date,
        year: Int,
        months: [MonthData],
        hasData: Bool,
        currency: SupportedCurrency = .chf
    ) {
        self.date = date
        self.year = year
        self.months = months
        self.hasData = hasData
        self.currency = currency
    }

    static var preview: YearOverviewEntry {
        let currentYear = Calendar.current.component(.year, from: Date())
        let currentMonth = Calendar.current.component(.month, from: Date())

        let months = (1...12).map { month in
            MonthData(
                id: "no-budget-\(month)",
                month: month,
                year: currentYear,
                shortName: shortMonthName(for: month),
                available: Decimal(Int.random(in: 500...3000)),
                isCurrentMonth: month == currentMonth
            )
        }

        return YearOverviewEntry(
            date: Date(),
            year: currentYear,
            months: months,
            hasData: true
        )
    }

    static var empty: YearOverviewEntry {
        let currentYear = Calendar.current.component(.year, from: Date())

        let months = (1...12).map { month in
            MonthData(
                id: "empty-\(month)",
                month: month,
                year: currentYear,
                shortName: shortMonthName(for: month),
                available: nil,
                isCurrentMonth: false
            )
        }

        return YearOverviewEntry(
            date: Date(),
            year: currentYear,
            months: months,
            hasData: false
        )
    }

    private static func shortMonthName(for month: Int) -> String {
        var components = DateComponents()
        components.month = month
        components.year = Calendar.current.component(.year, from: Date())
        components.day = 1

        if let date = Calendar.current.date(from: components) {
            return Formatters.shortMonth.string(from: date).capitalized
        }
        return "\(month)"
    }
}
