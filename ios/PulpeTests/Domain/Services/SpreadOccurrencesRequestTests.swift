import Foundation
@testable import Pulpe
import Testing

/// PUL-17 Lot C — the `GET /budget-lines/spread/:id` contract as exercised by
/// `BudgetLineService.getSpreadOccurrences`. Drives a test-configured `APIClient`
/// over the real decode path, asserting:
///   - the request is a GET on `/budget-lines/spread/{id}`,
///   - the `{ success, data: [...] }` envelope decodes into `[SpreadOccurrence]`,
///   - `checkedAt` / `originalAmount` are optional and survive null/absent,
///   - `period` reflects the flattened month/year for payDay-aware comparison.
@Suite("BudgetLineService.getSpreadOccurrences contract", .serialized)
struct SpreadOccurrencesRequestTests {
    @Test
    func getSpreadOccurrences_getsCorrectPath_andDecodesEnvelope() async throws {
        let recorder = RequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            return (makeHTTPResponse(for: request, statusCode: 200), Self.responseData())
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let apiClient = makeInterceptedAPIClient()
        let occurrences: [SpreadOccurrence] = try await apiClient.request(
            .budgetLinesSpreadOccurrences(spreadGroupId: "group-1"), method: .get
        )

        #expect(recorder.method == "GET")
        #expect(recorder.path == "/budget-lines/spread/group-1")
        #expect(occurrences.count == 3)

        let june = try #require(occurrences.first)
        #expect(june.budgetLineId == "line-jun")
        #expect(june.month == 6)
        #expect(june.year == 2026)
        #expect(june.name == "Impôts")
        #expect(june.amount == 80)
        #expect(june.kind == .expense)
        #expect(june.consumed == 30)
        #expect(june.transactionCount == 2)
        #expect(june.period == BudgetPeriod(month: 6, year: 2026))
    }

    @Test
    func getSpreadOccurrences_decodesCheckedAndOriginalAmount() async throws {
        InterceptingURLProtocol.requestHandler = { request in
            (makeHTTPResponse(for: request, statusCode: 200), Self.responseData())
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let apiClient = makeInterceptedAPIClient()
        let occurrences: [SpreadOccurrence] = try await apiClient.request(
            .budgetLinesSpreadOccurrences(spreadGroupId: "group-1"), method: .get
        )

        // June: no checkedAt, no originalAmount.
        #expect(occurrences[0].isChecked == false)
        #expect(occurrences[0].originalAmount == nil)
        // July: checked + carries an originalAmount (multi-currency tranche).
        #expect(occurrences[1].isChecked)
        #expect(occurrences[1].originalAmount == 100)
        // August: absent originalAmount key decodes to nil.
        #expect(occurrences[2].originalAmount == nil)
    }

    @Test
    func getSpreadOccurrences_decodesEmptyList() async throws {
        InterceptingURLProtocol.requestHandler = { request in
            (makeHTTPResponse(for: request, statusCode: 200), Data(#"{ "success": true, "data": [] }"#.utf8))
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let apiClient = makeInterceptedAPIClient()
        let occurrences: [SpreadOccurrence] = try await apiClient.request(
            .budgetLinesSpreadOccurrences(spreadGroupId: "group-1"), method: .get
        )

        #expect(occurrences.isEmpty)
    }

    // MARK: - Helpers

    private static func responseData() -> Data {
        let json = """
        {
          "success": true,
          "data": [
            {
              "budgetLineId": "line-jun", "budgetId": "budget-jun",
              "month": 6, "year": 2026, "name": "Impôts", "amount": 80,
              "kind": "expense", "checkedAt": null, "consumed": 30, "transactionCount": 2
            },
            {
              "budgetLineId": "line-jul", "budgetId": "budget-jul",
              "month": 7, "year": 2026, "name": "Impôts", "amount": 93,
              "kind": "expense", "checkedAt": "2026-07-02T00:00:00Z", "originalAmount": 100,
              "consumed": 0, "transactionCount": 0
            },
            {
              "budgetLineId": "line-aug", "budgetId": "budget-aug",
              "month": 8, "year": 2026, "name": "Impôts", "amount": 80,
              "kind": "expense", "checkedAt": null, "consumed": 0, "transactionCount": 0
            }
          ]
        }
        """
        return Data(json.utf8)
    }
}
