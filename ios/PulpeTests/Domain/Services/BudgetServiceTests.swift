import Foundation
@testable import Pulpe
import Testing

@Suite(.serialized)
struct BudgetServiceTests {
    @Test("the current month comes from the light list of its year, never from the full list")
    func getCurrentMonthBudget_asksOnlyForMonthAndYear() async throws {
        let period = BudgetPeriodCalculator.periodForDate(Date(), payDayOfMonth: 27)
        let otherMonth = period.month == 1 ? 2 : 1
        let url = AtomicProperty<URL?>(nil)
        InterceptingURLProtocol.requestHandler = { request in
            url.set(request.url)
            let body = """
            {"success": true, "data": [{"id": "other", "month": \(otherMonth), "year": \(period.year)},
                                       {"id": "current", "month": \(period.month), "year": \(period.year)}]}
            """
            return (makeHTTPResponse(for: request, statusCode: 200), Data(body.utf8))
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let budget = try await makeSUT().getCurrentMonthBudget(payDayOfMonth: 27)

        #expect(budget?.id == "current")
        #expect(url.value?.path == "/budgets")
        #expect(url.value?.query == "fields=month,year&year=\(period.year)")
    }

    private func makeSUT() -> BudgetService {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [InterceptingURLProtocol.self]
        return BudgetService(apiClient: APIClient(
            session: URLSession(configuration: configuration),
            baseURL: URL(string: "https://pulpe.test") ?? URL(fileURLWithPath: "/"),
            authTokenProvider: { "test-token" },
            clientKeyProvider: { nil }
        ))
    }
}
