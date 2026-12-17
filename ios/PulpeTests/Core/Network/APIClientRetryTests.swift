import Foundation
@testable import Pulpe
import Testing

@Suite(.serialized)
struct APIClientRetryTests {
    private let baseURL = URL(string: "https://pulpe.test") ?? URL(fileURLWithPath: "/")

    // `.tags` is a GET endpoint sent as POST: the decision must follow the method on the wire.
    @Test(arguments: [URLError.Code.timedOut, .networkConnectionLost, .dataLengthExceedsMaximum])
    func request_postFailsAfterReachingServer_isSentOnceAndSurfacesNetworkError(code: URLError.Code) async {
        let attempts = AttemptCounter()
        InterceptingURLProtocol.requestHandler = { _ in
            attempts.increment()
            throw URLError(code)
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        await expectNetworkError(code) {
            let _: Payload = try await makeSUT().request(.tags, body: ["name": "Vacances"], method: .post)
        }
        #expect(attempts.value == 1)
    }

    @Test func requestVoid_postConnectionLost_isSentOnceAndSurfacesNetworkError() async {
        let attempts = AttemptCounter()
        InterceptingURLProtocol.requestHandler = { _ in
            attempts.increment()
            throw URLError(.networkConnectionLost)
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        await expectNetworkError(.networkConnectionLost) {
            try await makeSUT().requestVoid(.feedback, body: ["message": "Une idée"])
        }
        #expect(attempts.value == 1)
    }

    @Test(arguments: [URLError.Code.cannotConnectToHost, .secureConnectionFailed])
    func request_postNeverReachedServer_isRetriedOnce(code: URLError.Code) async throws {
        let attempts = AttemptCounter()
        InterceptingURLProtocol.requestHandler = { request in
            if attempts.increment() == 1 { throw URLError(code) }
            return (makeHTTPResponse(for: request, statusCode: 201), Data(#"{"id":"tag-1"}"#.utf8))
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let payload: Payload = try await makeSUT().request(.tags, body: ["name": "Vacances"], method: .post)

        #expect(payload.id == "tag-1")
        #expect(attempts.value == 2)
    }

    @Test func request_getTimesOut_isRetriedOnce() async throws {
        let attempts = AttemptCounter()
        InterceptingURLProtocol.requestHandler = { request in
            if attempts.increment() == 1 { throw URLError(.timedOut) }
            return (makeHTTPResponse(for: request, statusCode: 200), Data(#"{"id":"user-1"}"#.utf8))
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let payload: Payload = try await makeSUT().request(.userProfile)

        #expect(payload.id == "user-1")
        #expect(attempts.value == 2)
    }

    private func expectNetworkError(_ code: URLError.Code, from operation: () async throws -> Void) async {
        do {
            try await operation()
            Issue.record("Expected the request to fail")
        } catch let APIError.networkError(underlying) {
            #expect((underlying as? URLError)?.code == code)
        } catch {
            Issue.record("Expected APIError.networkError, got \(error)")
        }
    }

    private func makeSUT() -> APIClient {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [InterceptingURLProtocol.self]
        return APIClient(
            session: URLSession(configuration: configuration),
            baseURL: baseURL,
            authTokenProvider: { "test-token" },
            clientKeyProvider: { nil }
        )
    }
}

private struct Payload: Decodable {
    let id: String
}

private final class AttemptCounter: @unchecked Sendable {
    private let lock = NSLock()
    private var count = 0

    var value: Int {
        lock.withLock { count }
    }

    @discardableResult
    func increment() -> Int {
        lock.withLock {
            count += 1
            return count
        }
    }
}
