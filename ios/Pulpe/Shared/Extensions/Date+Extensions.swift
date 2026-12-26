import Foundation

extension Date {
    /// Current month number (1-12)
    var month: Int {
        Calendar.current.component(.month, from: self)
    }

    /// Current year
    var year: Int {
        Calendar.current.component(.year, from: self)
    }

    /// Format as "Janvier 2024"
    var monthYearFormatted: String {
        Formatters.monthYear.string(from: self).capitalized
    }

    /// Format as "15 janvier"
    var dayMonthFormatted: String {
        Formatters.dayMonth.string(from: self)
    }

    /// Format as "15 janv. 2026".
    ///
    /// Use instead of the `Date.FormatStyle` default, which resolves against
    /// `Locale.autoupdatingCurrent` — the *device* language, not the one chosen in the app.
    /// The gap is invisible while everything is French and shows up as one screen in two
    /// languages the day someone switches.
    var abbreviatedDateFormatted: String {
        formatted(
            Date.FormatStyle(date: .abbreviated, time: .omitted)
                .locale(AppLocale.currentUILocale)
        )
    }

    /// Create a date from month and year
    static func from(month: Int, year: Int) -> Date? {
        var components = DateComponents()
        components.month = month
        components.year = year
        components.day = 1
        return Calendar.current.date(from: components)
    }

    /// « Aujourd'hui », « Hier », « Lundi » for a day already lived this week, else « 28 décembre »: a
    /// day name alone would read as the one that has passed.
    var relativeFormatted: String {
        let calendar = Calendar.current
        let now = Date()

        if calendar.isDateInToday(self) {
            return AppLocale.string("Aujourd’hui")
        }
        if calendar.isDateInYesterday(self) {
            return AppLocale.string("Hier")
        }

        guard let startOfWeek = calendar.date(
            from: calendar.dateComponents([.yearForWeekOfYear, .weekOfYear], from: now)
        ) else {
            return dayMonthFormatted
        }
        if self >= startOfWeek, self < now {
            return Formatters.weekday.string(from: self).capitalized
        }

        return dayMonthFormatted
    }
}
