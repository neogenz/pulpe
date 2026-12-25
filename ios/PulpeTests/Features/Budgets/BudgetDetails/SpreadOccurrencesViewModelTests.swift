import Foundation
@testable import Pulpe
import Testing

@Suite("SpreadOccurrencesSheetViewModel")
@MainActor
struct SpreadOccurrencesViewModelTests {
    private func occurrence(month: Int) -> SpreadOccurrence {
        SpreadOccurrence(
            budgetLineId: "l\(month)", budgetId: "b\(month)", month: month, year: 2026, name: "Vélo",
            amount: 100, kind: .expense, checkedAt: nil, originalAmount: nil, consumed: 0, transactionCount: 0
        )
    }

    private func makeViewModel(
        viewing month: Int, service: MockBudgetLineService
    ) throws -> SpreadOccurrencesSheetViewModel {
        let march = try #require(Calendar.current.date(from: DateComponents(year: 2026, month: 3, day: 15)))
        return SpreadOccurrencesSheetViewModel(
            spreadGroupId: "spread", referencePeriod: BudgetPeriod(month: month, year: 2026),
            payDayOfMonth: nil, service: service, now: march
        )
    }

    @Test func load_countsWhatIsClosedToday_notWhatPrecedesTheMonthViewed() async throws {
        let service = MockBudgetLineService()
        service.stubbedSpreadOccurrences = [4, 2, 3].map(occurrence)
        let viewModel = try makeViewModel(viewing: 4, service: service)
        #expect(!viewModel.isCurrentPeriod)

        await viewModel.load()

        #expect(service.requestedOccurrenceGroupIds == ["spread"])
        #expect(viewModel.items.map(\.occurrence.month) == [2, 3, 4])
        #expect(viewModel.items.map(\.isPast) == [true, true, false])
        #expect(viewModel.tracker?.cumulatedAmount == 100, "only February is over in March")
        #expect(!viewModel.isLoading)
    }

    @Test func load_failing_keepsTheErrorAndStopsLoading() async throws {
        let service = MockBudgetLineService()
        service.spreadError = APIError.invalidResponse
        let viewModel = try makeViewModel(viewing: 3, service: service)

        await viewModel.load()

        #expect(viewModel.isCurrentPeriod)
        #expect(viewModel.error != nil)
        #expect(viewModel.items.isEmpty)
        #expect(!viewModel.isLoading)
    }
}
