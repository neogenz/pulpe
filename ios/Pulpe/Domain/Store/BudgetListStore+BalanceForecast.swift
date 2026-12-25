import Foundation

extension BudgetListStore {
    /// Periods the forecast covers, the current one included.
    static let forecastHorizonMonths = 6

    /// Projected remaining balance over `forecastHorizonMonths` periods, `start` first,
    /// crossing into the next year when the horizon does. Uses the backend-computed
    /// `remaining` field (income + rollover - expenses) to match the "disponible" amounts
    /// shown in the budget list.
    func balanceForecasts(from start: BudgetPeriod) -> [MonthlyForecast] {
        let startIndex = BudgetPeriodCalculator.periodIndex(start)
        return (0..<Self.forecastHorizonMonths).compactMap { offset -> MonthlyForecast? in
            let period = BudgetPeriodCalculator.periodFromIndex(startIndex + offset)
            guard let budget = budgets.first(where: { $0.month == period.month && $0.year == period.year }),
                  let remaining = budget.remaining else {
                return nil
            }

            return MonthlyForecast(
                month: period.month,
                year: period.year,
                availableBalance: Double(truncating: remaining as NSDecimalNumber)
            )
        }
    }
}

struct MonthlyForecast: Identifiable, Equatable {
    let month: Int
    let year: Int
    let availableBalance: Double

    var id: String { "\(year)-\(month)" }

    /// "novembre", as running text writes it in the interface language.
    var monthName: String { Formatters.monthNameInText(for: month) }

    var shortMonthName: String {
        var components = DateComponents()
        components.month = month
        components.year = year
        components.day = 1

        if let date = Calendar.current.date(from: components) {
            return Formatters.shortMonth.string(from: date).capitalized
        }
        return "\(month)"
    }
}

/// Where the forecast is heading, read from the sign of each month's balance: the turn
/// the sheet's headline names. A balance of exactly zero counts as positive.
enum ForecastOutlook: Equatable {
    /// Every month stays at or above zero; carries the last one.
    case staysPositive(through: MonthlyForecast)
    /// Starts at or above zero, then a month dips below; carries that month.
    case tightens(in: MonthlyForecast)
    /// Starts below zero, then a month climbs back; carries that month.
    case recovers(in: MonthlyForecast)
    /// Every month stays below zero; carries the last one.
    case staysNegative(through: MonthlyForecast)

    init?(_ forecasts: [MonthlyForecast]) {
        guard let first = forecasts.first, let last = forecasts.last else { return nil }
        if first.availableBalance >= 0 {
            let dip = forecasts.first { $0.availableBalance < 0 }
            self = dip.map(Self.tightens(in:)) ?? .staysPositive(through: last)
        } else {
            let climb = forecasts.first { $0.availableBalance >= 0 }
            self = climb.map(Self.recovers(in:)) ?? .staysNegative(through: last)
        }
    }
}
