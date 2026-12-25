import Foundation
@testable import Pulpe
import Testing

@Suite("SavingsGoal deletion retry contract", .serialized)
struct SavingsGoalDeletionRequestTests {
    @Test("a transient failure replayed as not found stays typed")
    func deletionRetry_mapsNotFoundAfterTransientFailure() async throws {
        let recorder = RequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            if recorder.requests.count == 1 { throw URLError(.networkConnectionLost) }
            let body = #"{"success":false,"code":"ERR_SAVINGS_GOAL_NOT_FOUND","message":"Savings goal not found"}"#
            return (makeHTTPResponse(for: request, statusCode: 404), Data(body.utf8))
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        do {
            try await makeInterceptedAPIClient().requestVoid(
                .savingsGoalDeletion(id: "goal-1"),
                body: SavingsGoalDeletionCommand(
                    mode: .goalForecastsAndTransactions,
                    revision: SavingsGoalDeletionRevision(
                        templateLines: [],
                        budgetLines: [],
                        transactions: []
                    )
                ),
                method: .post
            )
            Issue.record("Expected the replay to return a typed not-found error")
        } catch let error as APIError {
            guard case .savingsGoalNotFound = error else {
                Issue.record("Expected savingsGoalNotFound, got \(error)")
                return
            }
        }

        let requests = recorder.requests
        #expect(requests.count == 2)
        #expect(requests.allSatisfy { $0.httpMethod == "POST" })
        #expect(requests.allSatisfy { $0.url?.path == "/savings-goals/goal-1/deletion" })
        let bodies = requests.compactMap(\.httpBody).compactMap {
            try? JSONSerialization.jsonObject(with: $0) as? NSDictionary
        }
        #expect(bodies.count == 2)
        #expect(bodies.first == bodies.last)
    }
}
