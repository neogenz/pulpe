import Foundation

/// A concrete `{year, month}` target inside a spread window (PUL-17).
/// Identifiable by its sortable ordinal so the grid keeps stable identity.
struct SpreadMonth: Identifiable, Hashable, Sendable {
    let year: Int
    let month: Int

    /// A total order used for sorting and range maths.
    var ordinal: Int { BudgetPeriodCalculator.periodIndex(BudgetPeriod(month: month, year: year)) }

    var id: Int { ordinal }

    /// Capitalized month name, e.g. "Janvier".
    var name: String { Formatters.monthName(for: month) }

    /// « janvier 2026 », as a month reads inside a sentence (V2 `Lissage`): the De/À rows.
    var longName: String { "\(Formatters.monthNameInText(for: month)) \(year)" }

    /// "nov. 26" — a month tile's label.
    var shortLabel: String { "\(Formatters.shortMonthName(for: month)) \(String(format: "%02d", year % 100))" }

    static func from(ordinal: Int) -> SpreadMonth {
        let period = BudgetPeriodCalculator.periodFromIndex(ordinal)
        return SpreadMonth(year: period.year, month: period.month)
    }

    /// Every month from `start` through `end` inclusive, ascending.
    /// Empty when `end` precedes `start`.
    static func range(from start: SpreadMonth, to end: SpreadMonth) -> [SpreadMonth] {
        guard end.ordinal >= start.ordinal else { return [] }
        return (start.ordinal...end.ordinal).map(SpreadMonth.from(ordinal:))
    }
}
