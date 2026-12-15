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

    /// The gallery's sample: twelve months from today, the last four still to create.
    static var preview: YearOverviewEntry {
        let calendar = Calendar.current
        let samples: [Decimal?] = [
            3_675.02, 2_420.10, 809.02, 809.02, 1_215.50, 809.02, -140, 2_645.02, nil, nil, nil, nil
        ]
        let months = samples.enumerated().map { offset, available in
            let date = calendar.date(byAdding: .month, value: offset, to: Date()) ?? Date()
            let month = calendar.component(.month, from: date)
            let year = calendar.component(.year, from: date)
            return MonthData(
                id: available == nil ? "no-budget-\(month)-\(year)" : "preview-\(month)-\(year)",
                month: month,
                year: year,
                shortName: Formatters.shortMonth.string(from: date).capitalized,
                available: available,
                isCurrentMonth: offset == 0,
                isFuture: offset > 0
            )
        }

        return YearOverviewEntry(
            date: Date(),
            year: calendar.component(.year, from: Date()),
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
