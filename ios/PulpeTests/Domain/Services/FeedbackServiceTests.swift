import Foundation
@testable import Pulpe
import Testing

@Suite("Feedback service", .serialized)
struct FeedbackServiceTests {
    @Test
    func submit_sendsAuthenticatedPostWithMinimalPayload_andAccepts204() async throws {
        let recorder = RequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            return (makeHTTPResponse(for: request, statusCode: 204), Data())
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let service = FeedbackService(apiClient: makeAPIClient())
        try await service.submit(
            FeedbackSubmission(
                overallRating: .good,
                appVersion: "1.4.3",
                iosVersion: "26.0"
            )
        )

        let request = try #require(recorder.request)
        #expect(request.httpMethod == "POST")
        #expect(request.url?.path == "/v1/feedback")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer feedback-token")
        #expect(request.value(forHTTPHeaderField: "Content-Type") == "application/json")
        #expect(recorder.json == [
            "overallRating": 4,
            "appVersion": "1.4.3",
            "iosVersion": "26.0",
        ])
    }

    @Test
    func submit_encodesEveryOptionalFieldWithContractNames() async throws {
        let recorder = RequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            return (makeHTTPResponse(for: request, statusCode: 204), Data())
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let service = FeedbackService(apiClient: makeAPIClient())
        try await service.submit(
            FeedbackSubmission(
                overallRating: .veryGood,
                ratings: [
                    .onboarding: .good,
                    .budgetClarity: .okay,
                    .currentMonth: .veryGood,
                    .futurePlanning: .difficult,
                    .homeClarity: .good,
                ],
                comment: "Simple et clair",
                appVersion: "1.4.3",
                iosVersion: "26.0"
            )
        )

        #expect(recorder.json == [
            "overallRating": 5,
            "onboarding": 4,
            "budgetClarity": 3,
            "currentMonth": 5,
            "futurePlanning": 2,
            "homeClarity": 4,
            "comment": "Simple et clair",
            "appVersion": "1.4.3",
            "iosVersion": "26.0",
        ])
    }

    @Test
    func hasSubmitted_onSuccess_getsAuthenticatedStatus() async throws {
        let recorder = RequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            return (makeHTTPResponse(for: request, statusCode: 200), Data(#"{"hasSubmitted":true}"#.utf8))
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let hasSubmitted = try await FeedbackService(apiClient: makeAPIClient()).hasSubmitted()

        #expect(hasSubmitted)
        let request = try #require(recorder.request)
        #expect(request.httpMethod == "GET")
        #expect(request.url?.path == "/v1/feedback/status")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer feedback-token")
    }

    @Test
    func hasSubmitted_onServerError_throwsSoInvitationFailsClosed() async {
        InterceptingURLProtocol.requestHandler = { request in
            (makeHTTPResponse(for: request, statusCode: 500), Data())
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        await #expect(throws: (any Error).self) {
            _ = try await FeedbackService(apiClient: makeAPIClient()).hasSubmitted()
        }
    }

    private func makeAPIClient() -> APIClient {
        makeInterceptedAPIClient(baseURL: "https://pulpe.test/v1", token: "feedback-token")
    }
}
