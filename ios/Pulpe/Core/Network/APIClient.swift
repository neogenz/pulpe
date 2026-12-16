import Foundation
import OSLog
import Supabase

/// Thread-safe API client with token management
actor APIClient {
    static let shared = APIClient()

    private let session: URLSession
    private let baseURL: URL
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder
    private let authTokenProvider: @Sendable () async -> String?
    private let clientKeyProvider: @Sendable () async -> String?
    private let forceRefreshAccessToken: @Sendable () async throws -> String?
    private let invalidateSession: @Sendable () async -> Void

    private init() {
        self.session = Self.makeDefaultSession()
        self.baseURL = AppConfiguration.apiBaseURL
        self.decoder = Self.makeDecoder()
        self.encoder = Self.makeEncoder()
        // SDK-owned session is the single source of truth (PUL-132).
        // Reading from a separate keychain slot would race / drift with PulpeAuthStorage.
        self.authTokenProvider = {
            await AuthService.shared.getAccessToken()
        }
        self.clientKeyProvider = {
            await ClientKeyManager.shared.resolveClientKey()
        }
        self.forceRefreshAccessToken = {
            try await AuthService.shared.forceRefreshAccessToken(source: "api_401")
        }
        self.invalidateSession = {
            try? await AuthService.shared.logout()
            await MainActor.run {
                NotificationCenter.default.post(name: .sessionExpired, object: nil)
            }
        }
    }

    init(
        session: URLSession,
        baseURL: URL,
        authTokenProvider: @escaping @Sendable () async -> String?,
        clientKeyProvider: @escaping @Sendable () async -> String?,
        forceRefreshAccessToken: (@Sendable () async throws -> String?)? = nil,
        invalidateSession: (@Sendable () async -> Void)? = nil
    ) {
        self.session = session
        self.baseURL = baseURL
        self.decoder = Self.makeDecoder()
        self.encoder = Self.makeEncoder()
        self.authTokenProvider = authTokenProvider
        self.clientKeyProvider = clientKeyProvider
        self.forceRefreshAccessToken = forceRefreshAccessToken ?? {
            try await AuthService.shared.forceRefreshAccessToken(source: "api_401")
        }
        self.invalidateSession = invalidateSession ?? {
            try? await AuthService.shared.logout()
            await MainActor.run {
                NotificationCenter.default.post(name: .sessionExpired, object: nil)
            }
        }
    }

    private static func makeDefaultSession() -> URLSession {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = AppConfiguration.requestTimeout
        config.timeoutIntervalForResource = AppConfiguration.resourceTimeout

        // Always fetch from network - caching is handled by Stores (SWR pattern)
        config.requestCachePolicy = .reloadIgnoringLocalCacheData

        return URLSession(configuration: config)
    }

    private static func makeDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        let iso8601WithFractional = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        let iso8601Standard = Date.ISO8601FormatStyle()

        // Configure date decoding for ISO8601 with timezone
        // Reuse parsing strategies captured by the decoder strategy to avoid per-date allocations.
        decoder.dateDecodingStrategy = .custom { dateDecoder in
            let container = try dateDecoder.singleValueContainer()
            let dateString = try container.decode(String.self)

            // Try fractional seconds first (most common)
            if let date = try? iso8601WithFractional.parse(dateString) {
                return date
            }

            // Fallback to standard ISO8601
            if let date = try? iso8601Standard.parse(dateString) {
                return date
            }

            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Cannot decode date: \(dateString)"
            )
        }

        return decoder
    }

    private static func makeEncoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }

    // MARK: - Public API

    /// Perform a request and decode the response
    func request<T: Decodable>(
        _ endpoint: Endpoint,
        body: Encodable? = nil,
        method: HTTPMethod? = nil,
        isRetry: Bool = false
    ) async throws -> T {
        let request = try await buildRequest(endpoint, body: body, method: method)
        return try await performRequest(request, endpoint: endpoint, body: body, method: method, isRetry: isRetry)
    }

    /// Perform a request without response body
    func requestVoid(
        _ endpoint: Endpoint,
        body: Encodable? = nil,
        method: HTTPMethod? = nil,
        isRetry: Bool = false,
        retryAccessToken: String? = nil
    ) async throws {
        let request = try await buildRequest(endpoint, body: body, method: method, accessToken: retryAccessToken)

        let data: Data
        let response: URLResponse

        do {
            (data, response) = try await session.data(for: request)
        } catch {
            if !isRetry, Self.shouldRetry(after: error, request: request, endpoint: endpoint) {
                logRetry(error, request: request)
                try await requestVoid(endpoint, body: body, method: method, isRetry: true)
                return
            }
            logNetworkError(error, request: request)
            throw APIError.networkError(error)
        }

        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }
        logRequest(request, response: httpResponse)

        // Handle 401 - try token refresh (once only to prevent infinite retry loop)
        if httpResponse.statusCode == 401 {
            captureUnauthorized(response: httpResponse, endpoint: endpoint, isRetry: isRetry)
            let token = try await handleUnauthorized(isRetry: isRetry)
            try await requestVoid(endpoint, body: body, method: method, isRetry: true, retryAccessToken: token)
            return
        }

        guard (200...299).contains(httpResponse.statusCode) else {
            throw try parseError(from: data, statusCode: httpResponse.statusCode)
        }
    }

    // MARK: - Private

    private func buildRequest(
        _ endpoint: Endpoint,
        body: Encodable?,
        method: HTTPMethod?,
        accessToken: String? = nil
    ) async throws -> URLRequest {
        var request = endpoint.urlRequest(baseURL: baseURL)

        if let method {
            request.httpMethod = method.rawValue
        }

        var token = accessToken
        if token == nil { token = await authTokenProvider() }
        if let token, !token.isEmpty {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        if let clientKey = await clientKeyProvider(), !clientKey.isEmpty {
            request.setValue(clientKey, forHTTPHeaderField: "X-Client-Key")
        }
        request.setValue(
            UUID().uuidString.lowercased(),
            forHTTPHeaderField: "X-Request-Id"
        )

        if let body {
            request.httpBody = try encoder.encode(body)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }

        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }

    private func performRequest<T: Decodable>(
        _ request: URLRequest,
        endpoint: Endpoint,
        body: Encodable?,
        method: HTTPMethod?,
        isRetry: Bool = false
    ) async throws -> T {
        let data: Data
        let response: URLResponse

        do {
            (data, response) = try await session.data(for: request)
        } catch {
            if !isRetry, Self.shouldRetry(after: error, request: request, endpoint: endpoint) {
                logRetry(error, request: request)
                return try await performRequest(request, endpoint: endpoint, body: body, method: method, isRetry: true)
            }
            logNetworkError(error, request: request)
            throw APIError.networkError(error)
        }

        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }

        logRequest(request, response: httpResponse)

        // Handle 401 - try token refresh (once only to prevent infinite retry loop)
        if httpResponse.statusCode == 401 {
            captureUnauthorized(response: httpResponse, endpoint: endpoint, isRetry: isRetry)
            let token = try await handleUnauthorized(isRetry: isRetry)
            var retryRequest = request
            retryRequest.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            return try await performRequest(
                retryRequest, endpoint: endpoint, body: body, method: method, isRetry: true
            )
        }

        guard (200...299).contains(httpResponse.statusCode) else {
            throw try parseError(from: data, statusCode: httpResponse.statusCode)
        }

        // Try to decode as APIResponse first
        if let apiResponse = try? decoder.decode(APIResponse<T>.self, from: data) {
            if apiResponse.success, let responseData = apiResponse.data {
                return responseData
            } else if !apiResponse.success {
                throw APIError.from(
                    code: apiResponse.code,
                    message: apiResponse.error ?? apiResponse.message,
                    statusCode: httpResponse.statusCode
                )
            }
        }

        // Fallback: decode directly
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decodingError(error)
        }
    }

    private func parseError(from data: Data, statusCode: Int) throws -> APIError {
        // Try to decode error response
        if let errorResponse = try? decoder.decode(APIResponse<EmptyResponse>.self, from: data) {
            let error = APIError.from(
                code: errorResponse.code,
                message: errorResponse.message ?? errorResponse.error,
                statusCode: statusCode
            )
            broadcastErrorNotifications(error)
            return error
        }

        // Fallback to status code
        return statusCodeError(statusCode)
    }

    private func broadcastErrorNotifications(_ error: APIError) {
        if case .maintenance = error {
            Task { @MainActor in
                NotificationCenter.default.post(name: .maintenanceModeDetected, object: nil)
            }
        }
        if case .clientKeyInvalid = error {
            Task { @MainActor in
                NotificationCenter.default.post(name: .clientKeyCheckFailed, object: nil)
            }
        }
    }

    private func statusCodeError(_ statusCode: Int) -> APIError {
        switch statusCode {
        case 400:
            return .validationError(details: [AppLocale.string("Quelque chose ne colle pas — vérifie ta saisie")])
        case 401:
            return .unauthorized
        case 403:
            return .forbidden
        case 404:
            return .notFound
        case 409:
            return .conflict(message: AppLocale.string("Cette action entre en conflit — réessaie"))
        case 429:
            return .rateLimited
        case 500...599:
            return .serverError(message: AppLocale.string("Quelque chose n'a pas fonctionné — réessaie"))
        default:
            return .unknown(statusCode: statusCode)
        }
    }

    private func handleUnauthorized(isRetry: Bool) async throws -> String {
        guard !isRetry else { throw APIError.unauthorized }
        return try await refreshTokenForRetry()
    }

    private func refreshTokenForRetry() async throws -> String {
        let token: String?
        do {
            token = try await forceRefreshAccessToken()
        } catch {
            // A definitive 4xx from the auth server means the refresh token itself was
            // rejected — retrying can never succeed, so end the session instead of
            // looping on the network-error screen. Unconfirmed `sessionMissing`,
            // URLError, 5xx, 408 and 429 stay retryable (PUL-278: no logout on
            // transient failures).
            if Self.isDefinitiveRefreshRejection(error) {
                await invalidateSession()
                throw APIError.unauthorized
            }
            throw APIError.networkError(error)
        }

        guard let token else {
            await invalidateSession()
            throw APIError.unauthorized
        }
        guard !token.isEmpty else {
            throw APIError.invalidResponse
        }
        return token
    }
}

// MARK: - Error Classification

extension APIClient {
    /// True when the auth server processed the refresh request and refused it.
    /// The SDK already maps its four terminal codes to `sessionMissing` after
    /// clearing storage (handled upstream via the `nil` return), so any `.api`
    /// 4xx reaching here is a rejection outside that list — except 408/429,
    /// which are load conditions, not verdicts on the token.
    private static func isDefinitiveRefreshRejection(_ error: Error) -> Bool {
        guard case .api(_, _, _, let response) = error as? AuthError else { return false }
        return (400..<500).contains(response.statusCode)
            && response.statusCode != 408
            && response.statusCode != 429
    }

    /// Transient network errors that are worth retrying once. A timeout, a dropped connection or
    /// an oversized response can arrive after the server saved the request, so those are replayed
    /// only when sending the request twice has the same effect as once (RFC 9110 §9.2.2);
    /// replaying a POST there would create a second transaction or budget line.
    private static func shouldRetry(after error: Error, request: URLRequest, endpoint: Endpoint) -> Bool {
        guard let urlError = error as? URLError else { return false }
        switch urlError.code {
        case .cannotConnectToHost,
             .secureConnectionFailed:
            return true
        case .timedOut,
             .networkConnectionLost,
             .dataLengthExceedsMaximum: // -1103 "resource exceeds maximum size"
            return isSafeToReplay(request, endpoint: endpoint)
        default:
            return false
        }
    }

    private static func isSafeToReplay(_ request: URLRequest, endpoint: Endpoint) -> Bool {
        // A replayed goal deletion answers ERR_SAVINGS_GOAL_NOT_FOUND, which
        // SavingsGoalStore settles as the deletion it already committed.
        if case .savingsGoalDeletion = endpoint { return true }
        return ["GET", "HEAD", "PUT", "DELETE", "OPTIONS"].contains(request.httpMethod)
    }

    static func networkErrorDiagnostic(_ error: Error, requestID: String) -> String {
        var diagnostic = "requestId=\(requestID) errorType=\(String(reflecting: type(of: error)))"
        if let urlError = error as? URLError {
            diagnostic += " errorCode=\(urlError.code.rawValue)"
        }
        return diagnostic
    }
}

private extension APIClient {
    func logRetry(_ error: Error, request: URLRequest) {
        let requestID = request.value(forHTTPHeaderField: "X-Request-Id") ?? "?"
        let summary = Self.networkErrorDiagnostic(error, requestID: requestID)
        Logger.network.warning("Retrying network request \(summary, privacy: .public)")
    }

    func logRequest(_ request: URLRequest, response: HTTPURLResponse) {
        let method = request.httpMethod ?? "?"
        let path = request.url?.path ?? "?"
        let status = response.statusCode
        let requestID = request.value(forHTTPHeaderField: "X-Request-Id") ?? "?"
        let summary = "\(method) \(path) \(status) requestId=\(requestID)"

        #if DEBUG
        Logger.network.debug("HTTP \(summary, privacy: .public)")
        #endif
        if status >= 400 {
            Logger.network.error("HTTP failed \(summary, privacy: .public)")
        }
    }

    func logNetworkError(_ error: Error, request: URLRequest) {
        let requestID = request.value(forHTTPHeaderField: "X-Request-Id") ?? "?"
        let summary = Self.networkErrorDiagnostic(error, requestID: requestID)
        Logger.network.error("Network request failed \(summary, privacy: .public)")
    }
}

extension APIClient {
    private func captureUnauthorized(response: HTTPURLResponse, endpoint: Endpoint, isRetry: Bool) {
        AnalyticsService.captureAuthSessionDiagnostic(
            source: "backend_api",
            outcome: "unauthorized",
            status: response.statusCode,
            requestID: response.value(forHTTPHeaderField: "X-Request-Id"),
            endpoint: Self.diagnosticPath(for: endpoint),
            isRetry: isRetry
        )
    }

    static func diagnosticPath(for endpoint: Endpoint) -> String {
        "/" + endpoint.path
            .split(separator: "/")
            .map { UUID(uuidString: String($0)) == nil ? String($0) : ":id" }
            .joined(separator: "/")
    }
}

// MARK: - Helper Types

private struct EmptyResponse: Decodable {}
