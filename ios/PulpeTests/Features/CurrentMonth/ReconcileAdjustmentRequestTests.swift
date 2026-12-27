import Foundation
@testable import Pulpe
import Testing

/// PUL-391 CA10: the gap the reconciliation notes names no account, so the server gives it the default
/// one. Driven through the real write — `ReconcileAccountsFlow` → `TransactionService` → `APIClient` —
/// down to the bytes of the request: an explicit null would keep the gap off every account.
@Suite("CA10: the reconciliation gap goes out without an account key", .serialized)
@MainActor
struct ReconcileAdjustmentRequestTests {
    @Test("the gap's POST body has no account key")
    func submitAdjustment_postsNoAccountKey() async throws {
        let recorder = RequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            return (makeHTTPResponse(for: request, statusCode: 201), try Self.echo())
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let service = TransactionService(apiClient: makeInterceptedAPIClient(), onCreated: { _ in })
        let flow = ReconcileAccountsFlow(
            budgetId: "budget-current",
            entryName: "Écart avec mes comptes",
            createTransaction: { try await service.createTransaction($0) },
            onAdjustmentCreated: { _ in },
            onCompleted: { _ in }
        )
        // Compte courant typed at 5 000 against a « Solde pointé » of 5 080: a gap of −80.
        flow.accounts[0].amountText = "5000"
        flow.compare()

        #expect(await flow.submitAdjustment(realizedBalance: 5080, of: "budget-current") == .written)

        #expect(recorder.method == "POST")
        #expect(recorder.path == "/transactions")
        let body = try #require(recorder.json)
        #expect(body["accountId"] == nil)
        #expect(body["name"] as? String == "Écart avec mes comptes")
        #expect(body["kind"] as? String == "expense")
        #expect((body["amount"] as? NSNumber)?.decimalValue == 80)
    }

    // MARK: - Helpers

    /// The created entry as `POST /transactions` returns it.
    nonisolated private static func echo() throws -> Data {
        let transaction = TestDataFactory.createTransaction(
            id: "adjustment-1", budgetId: "budget-current", amount: 80, kind: .expense, isChecked: true
        )
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return Data(#"{"success":true,"data":"#.utf8) + (try encoder.encode(transaction)) + Data("}".utf8)
    }
}
