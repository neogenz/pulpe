import Foundation
@testable import Pulpe
import Testing

/// A POST sent as a GET would never reach the vault routes, and `APIClient` would replay it.
@Suite(.serialized)
struct EncryptionAPITests {
    @Test func everyVaultWrite_isSentAsPostToItsRoute() async throws {
        let recorder = RequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            return (makeHTTPResponse(for: request, statusCode: 200), Data(#"{"recoveryKey":"AAAA-BBBB"}"#.utf8))
        }
        defer { InterceptingURLProtocol.requestHandler = nil }
        let sut = EncryptionAPI(apiClient: makeInterceptedAPIClient())

        try await sut.validateKey("key")
        _ = try await sut.setupRecoveryKey()
        _ = try await sut.regenerateRecoveryKey()
        try await sut.verifyRecoveryKey("AAAA-BBBB")
        try await sut.recover(recoveryKey: "AAAA-BBBB", newClientKeyHex: "new")
        _ = try await sut.changePin(oldClientKeyHex: "old", newClientKeyHex: "new")

        #expect(recorder.requests.map { "\($0.httpMethod ?? "") \($0.url?.path ?? "")" } == [
            "POST /encryption/validate-key",
            "POST /encryption/setup-recovery",
            "POST /encryption/regenerate-recovery",
            "POST /encryption/verify-recovery-key",
            "POST /encryption/recover",
            "POST /encryption/change-pin"
        ])
    }
}
