import Foundation
@testable import Pulpe
import Testing

@MainActor
struct DashboardStoreLogicTests {
    // MARK: - Balance Forecasts

    /// Fixed periods, so the horizon crosses the new year whatever month the suite runs in.
    private func forecastBudget(_ year: Int, _ month: Int, remaining: Decimal?) -> BudgetSparse {
        TestDataFactory.createBudgetSparse(id: "fc-\(year)-\(month)", month: month, year: year, remaining: remaining)
    }

    @Test func balanceForecasts_startsAtTheGivenMonthAndCrossesTheYearBoundary() {
        let periods = [(2026, 11), (2026, 12), (2027, 1), (2027, 2), (2027, 3), (2027, 4), (2027, 5), (2027, 6)]
        let store = DashboardStore(initialBudgets: periods.enumerated().map { offset, period in
            forecastBudget(period.0, period.1, remaining: Decimal(offset * 100))
        })

        let forecasts = store.balanceForecasts(from: BudgetPeriod(month: 12, year: 2026))

        #expect(forecasts.map(\.id) == ["2026-12", "2027-1", "2027-2", "2027-3", "2027-4", "2027-5"])
        #expect(forecasts.first?.availableBalance == 100)
    }

    @Test func balanceForecasts_leavesOutMonthsWithoutABudgetOrARemaining() {
        let store = DashboardStore(initialBudgets: [
            forecastBudget(2026, 12, remaining: 40),
            forecastBudget(2027, 1, remaining: nil),
        ])

        let forecasts = store.balanceForecasts(from: BudgetPeriod(month: 11, year: 2026))

        #expect(forecasts == [MonthlyForecast(month: 12, year: 2026, availableBalance: 40)])
    }

    @Test func balanceForecasts_emptyWhenNoData() {
        #expect(DashboardStore(initialBudgets: []).balanceForecasts(from: BudgetPeriod(month: 11, year: 2026)).isEmpty)
    }

    // MARK: - Forecast Outlook

    @Test func forecastOutlook_namesWhereTheBalanceTurns() {
        let nov = MonthlyForecast(month: 11, year: 2026, availableBalance: 1180)
        let dec = MonthlyForecast(month: 12, year: 2026, availableBalance: -40)
        let jan = MonthlyForecast(month: 1, year: 2027, availableBalance: 0)
        let feb = MonthlyForecast(month: 2, year: 2027, availableBalance: -300)

        #expect(ForecastOutlook([nov, jan]) == .staysPositive(through: jan))
        #expect(ForecastOutlook([nov, dec, jan]) == .tightens(in: dec))
        #expect(ForecastOutlook([dec, jan, feb]) == .recovers(in: jan))
        #expect(ForecastOutlook([dec, feb]) == .staysNegative(through: feb))
        #expect(ForecastOutlook([]) == nil)
    }
}
