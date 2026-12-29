import Foundation

/// Budget period calculation - Port of shared/src/calculators/budget-period.ts
///
/// Determines which budget month a date belongs to, accounting for a custom pay day
/// and the "quinzaine" rule:
/// - payDay <= 15 (1ere quinzaine): budget named after the START month
/// - payDay > 15 (2eme quinzaine): budget named after the END month
enum BudgetPeriodCalculator {
    static let payDayMin = 1
    static let payDayMax = 31

    // MARK: - Period for Date

    static func periodForDate(_ date: Date, payDayOfMonth: Int? = nil) -> BudgetPeriod {
        let calendar = Calendar.current
        let payDay = normalizedPayDay(payDayOfMonth)
        let calendarPeriod = BudgetPeriod(
            month: calendar.component(.month, from: date),
            year: calendar.component(.year, from: date)
        )
        // Before the pay day, the period opened the month before is still running. Past the 15th,
        // the budget is named after the month the period ends in.
        let offset = (calendar.component(.day, from: date) < payDay ? -1 : 0) + (payDay > 15 ? 1 : 0)
        return addMonths(calendarPeriod, offset)
    }

    // MARK: - Period Dates

    static func periodDates(month: Int, year: Int, payDayOfMonth: Int? = nil) -> BudgetPeriodDates {
        let payDay = normalizedPayDay(payDayOfMonth)
        let start = addMonths(BudgetPeriod(month: month, year: year), payDay > 15 ? -1 : 0)

        guard let startDate = date(in: start, day: payDay) else {
            assertionFailure("BudgetPeriodCalculator: invalid date component")
            return BudgetPeriodDates(startDate: Date(), endDate: Date())
        }
        // The day before the next pay day: with a pay day of 1, day 0 is the last day of the start month.
        let endDate = date(in: addMonths(start, 1), day: payDay - 1) ?? startDate

        return BudgetPeriodDates(startDate: startDate, endDate: endDate)
    }

    // MARK: - Format Period

    /// "5 mars - 4 avr." — a day and an abbreviated month name, so the label follows the
    /// interface **language**, never the currency. Mirrors `formatBudgetPeriod`, whose
    /// fourth parameter has always been a locale rather than a currency.
    static func formatPeriod(
        month: Int,
        year: Int,
        payDayOfMonth: Int?,
        language: SupportedLocale = AppLocale.current
    ) -> String? {
        guard let payDay = payDayOfMonth, payDay != 0, payDay != 1 else {
            return nil
        }

        let dates = periodDates(month: month, year: year, payDayOfMonth: payDay)

        let formatter = Formatters.dateFormatter("dMMM", in: language)
        let startStr = formatter.string(from: dates.startDate)
        let endStr = formatter.string(from: dates.endDate)

        return "\(startStr) - \(endStr)"
    }

    // MARK: - Compare Periods

    static func periodIndex(_ period: BudgetPeriod) -> Int {
        period.year * 12 + period.month
    }

    static func periodFromIndex(_ index: Int) -> BudgetPeriod {
        let year = (index - 1) / 12
        return BudgetPeriod(month: index - year * 12, year: year)
    }

    /// The period `months` after `period`, or before it when negative.
    static func addMonths(_ period: BudgetPeriod, _ months: Int) -> BudgetPeriod {
        periodFromIndex(periodIndex(period) + months)
    }

    static func comparePeriods(_ lhs: BudgetPeriod, _ rhs: BudgetPeriod) -> Int {
        (periodIndex(lhs) - periodIndex(rhs)).signum()
    }

    // MARK: - Private Helpers

    /// Between 1 and 31; none, or zero, is 1: the calendar month.
    private static func normalizedPayDay(_ payDay: Int?) -> Int {
        max(payDayMin, min(payDayMax, payDay ?? payDayMin))
    }

    /// The given day of the period's month, or its last day when the month is shorter.
    private static func date(in period: BudgetPeriod, day: Int) -> Date? {
        let calendar = Calendar.current
        let month = DateComponents(year: period.year, month: period.month)
        let lastDay = calendar.date(from: month).flatMap { calendar.range(of: .day, in: .month, for: $0)?.count } ?? 30
        return calendar.date(
            from: DateComponents(year: period.year, month: period.month, day: min(day, lastDay))
        )
    }
}
