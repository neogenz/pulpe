import Foundation
@testable import Pulpe
import Testing

@Suite(.serialized)
struct BudgetServiceTests {
    @Test("the current month comes from the light list of its year, never from the full list")
    func getCurrentMonthBudget_asksOnlyForMonthAndYear() async throws {
        let period = BudgetPeriodCalculator.periodForDate(Date(), payDayOfMonth: 27)
        let otherMonth = period.month == 1 ? 2 : 1
        let recorder = RequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            let body = """
            {"success": true, "data": [{"id": "other", "month": \(otherMonth), "year": \(period.year)},
                                       {"id": "current", "month": \(period.month), "year": \(period.year)}]}
            """
            return (makeHTTPResponse(for: request, statusCode: 200), Data(body.utf8))
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let budget = try await BudgetService(apiClient: makeInterceptedAPIClient())
            .getCurrentMonthBudget(payDayOfMonth: 27)

        #expect(budget?.id == "current")
        #expect(recorder.path == "/budgets")
        #expect(recorder.query == "fields=month,year&year=\(period.year)")
    }
}
