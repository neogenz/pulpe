import Foundation
@testable import Pulpe
import Testing

@Suite("Suggestion service", .serialized)
struct SuggestionServiceTests {
    private let baseURL = URL(string: "https://pulpe.test/v1") ?? URL(fileURLWithPath: "/")

    @Test
    func submit_postsAuthenticatedBody_andAccepts201WithEmptyBody() async throws {
        let recorder = SuggestionRequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            return (makeHTTPResponse(for: request, statusCode: 201), Data())
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        try await SuggestionService(apiClient: makeAPIClient()).submit(
            SuggestionSubmission(
                category: .idea,
                message: "Une vue annuelle",
                platform: "ios",
                appVersion: "1.4.3",
                screen: "account"
            )
        )

        let request = try #require(recorder.request)
        #expect(request.httpMethod == "POST")
        #expect(request.url?.path == "/v1/suggestions")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer suggestion-token")
        #expect(try jsonObject(from: request) == [
            "category": "idea",
            "message": "Une vue annuelle",
            "platform": "ios",
            "appVersion": "1.4.3",
            "screen": "account",
        ])
    }

    @Test
    func submit_withoutCategory_omitsTheKey() async throws {
        let recorder = SuggestionRequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            return (makeHTTPResponse(for: request, statusCode: 201), Data())
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        try await SuggestionService(apiClient: makeAPIClient()).submit(
            SuggestionSubmission(
                category: nil,
                message: "Bravo",
                platform: "ios",
                appVersion: "1.4.3",
                screen: "account"
            )
        )

        let body = try jsonObject(from: #require(recorder.request))
        #expect(body["category"] == nil)
        #expect(body.count == 4)
    }

    @Test
    func submit_onDailyLimitBody_throwsSuggestionDailyLimit() async {
        let error = await submitError(answering: "ERR_SUGGESTION_DAILY_LIMIT")
        guard case .suggestionDailyLimit = error else {
            Issue.record("Expected suggestionDailyLimit, got \(String(describing: error))")
            return
        }
    }

    @Test
    func submit_onThrottlerBody_throwsRateLimited() async {
        let error = await submitError(answering: "HTTP_429")
        guard case .rateLimited = error else {
            Issue.record("Expected rateLimited, got \(String(describing: error))")
            return
        }
    }

    private func submitError(answering code: String) async -> APIError? {
        InterceptingURLProtocol.requestHandler = { request in
            let body = #"{"success":false,"code":"\#(code)","message":"limit"}"#
            return (makeHTTPResponse(for: request, statusCode: 429), Data(body.utf8))
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        do {
            try await SuggestionService(apiClient: makeAPIClient()).submit(
                SuggestionSubmission(
                    category: nil,
                    message: "Encore",
                    platform: "ios",
                    appVersion: "1.4.3",
                    screen: "account"
                )
            )
            return nil
        } catch {
            return error as? APIError
        }
    }

    private func makeAPIClient() -> APIClient {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [InterceptingURLProtocol.self]
        return APIClient(
            session: URLSession(configuration: configuration),
            baseURL: baseURL,
            authTokenProvider: { "suggestion-token" },
            clientKeyProvider: { nil }
        )
    }

    private func jsonObject(from request: URLRequest) throws -> NSDictionary {
        let body = try #require(request.httpBody)
        return try #require(JSONSerialization.jsonObject(with: body) as? NSDictionary)
    }
}

private final class SuggestionRequestRecorder: @unchecked Sendable {
    private let lock = NSLock()
    private var storedRequest: URLRequest?

    func record(_ request: URLRequest) {
        var capturedRequest = request
        if capturedRequest.httpBody == nil, let stream = capturedRequest.httpBodyStream {
            stream.open()
            defer { stream.close() }

            var body = Data()
            var buffer = [UInt8](repeating: 0, count: 1_024)
            while stream.hasBytesAvailable {
                let count = stream.read(&buffer, maxLength: buffer.count)
                guard count > 0 else { break }
                body.append(buffer, count: count)
            }
            capturedRequest.httpBody = body
        }

        lock.lock()
        defer { lock.unlock() }
        storedRequest = capturedRequest
    }

    var request: URLRequest? {
        lock.lock()
        defer { lock.unlock() }
        return storedRequest
    }
}
