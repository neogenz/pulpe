import Foundation
@testable import Pulpe

/// URLProtocol that routes `https://pulpe.test/*` requests to a test-supplied handler.
/// Build the client with `makeInterceptedAPIClient()`, then assign `InterceptingURLProtocol.requestHandler`.
/// Always `defer { requestHandler = nil }`, and keep the suite `.serialized`: the handler is shared.
final class InterceptingURLProtocol: URLProtocol, @unchecked Sendable {
    nonisolated(unsafe) static var requestHandler:
        (@Sendable (URLRequest) throws -> (HTTPURLResponse, Data))?

    override static func canInit(with request: URLRequest) -> Bool {
        request.url?.host == "pulpe.test"
    }

    override static func canonicalRequest(for request: URLRequest) -> URLRequest {
        request
    }

    override func startLoading() {
        guard let handler = Self.requestHandler else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }

        do {
            let (response, data) = try handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

func makeInterceptedAPIClient(
    baseURL: String = "https://pulpe.test",
    token: String? = "test-token",
    clientKey: String? = nil,
    forceRefreshAccessToken: (@Sendable () async throws -> String?)? = nil,
    invalidateSession: (@Sendable () async -> Void)? = nil
) -> APIClient {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.protocolClasses = [InterceptingURLProtocol.self]
    return APIClient(
        session: URLSession(configuration: configuration),
        baseURL: URL(string: baseURL) ?? URL(fileURLWithPath: "/"),
        authTokenProvider: { token },
        clientKeyProvider: { clientKey },
        forceRefreshAccessToken: forceRefreshAccessToken,
        invalidateSession: invalidateSession
    )
}

/// Keeps every request the server saw; the shortcuts read the last one.
final class RequestRecorder: @unchecked Sendable {
    private let lock = NSLock()
    private var storage: [URLRequest] = []

    /// `URLSession` turns the body into a stream that reads only once, so it is kept as `httpBody`.
    func record(_ request: URLRequest) {
        var recorded = request
        if recorded.httpBody == nil, let stream = request.httpBodyStream {
            recorded.httpBody = Self.drain(stream)
        }
        lock.withLock { storage.append(recorded) }
    }

    var requests: [URLRequest] { lock.withLock { storage } }
    var request: URLRequest? { requests.last }
    var method: String? { request?.httpMethod }
    var path: String? { request?.url?.path }
    var query: String? { request?.url?.query }
    var body: Data? { request?.httpBody }

    var json: NSDictionary? {
        body.flatMap { try? JSONSerialization.jsonObject(with: $0) as? NSDictionary }
    }

    func decodeBody<Body: Decodable>(as type: Body.Type) throws -> Body {
        try JSONDecoder().decode(type, from: body ?? Data())
    }

    private static func drain(_ stream: InputStream) -> Data {
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 1024)
        while stream.hasBytesAvailable {
            let count = stream.read(&buffer, maxLength: buffer.count)
            if count <= 0 { break }
            data.append(buffer, count: count)
        }
        return data
    }
}

/// Builds an `HTTPURLResponse` for a test request. Falls back to a placeholder URL if the
/// request has none (avoids force-unwrap while keeping callsites terse).
func makeHTTPResponse(for request: URLRequest, statusCode: Int) -> HTTPURLResponse {
    let url = request.url
        ?? URL(string: "https://pulpe.test/fallback")
        ?? URL(fileURLWithPath: "/")
    guard let response = HTTPURLResponse(
        url: url,
        statusCode: statusCode,
        httpVersion: nil,
        headerFields: ["Content-Type": "application/json"]
    ) else {
        fatalError("Failed to create HTTPURLResponse")
    }
    return response
}
