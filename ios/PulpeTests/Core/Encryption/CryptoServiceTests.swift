import Foundation
@testable import Pulpe
import Testing

struct CryptoServiceTests {
    private let sut = CryptoService.shared
    private let validSalt = "aa" * 32 // 64-char hex

    /// Valid iteration count within bounds (uses minimum for faster tests)
    private let validIterations = CryptoService.minIterations

    // MARK: - deriveClientKey

    @Test func deriveClientKey_validInputs_returns64CharHex() async throws {
        let key = try await sut.deriveClientKey(pin: "1234", saltHex: validSalt, iterations: validIterations)
        #expect(key.count == 64)
        #expect(key.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil)
    }

    @Test func deriveClientKey_deterministic() async throws {
        let key1 = try await sut.deriveClientKey(pin: "1234", saltHex: validSalt, iterations: validIterations)
        let key2 = try await sut.deriveClientKey(pin: "1234", saltHex: validSalt, iterations: validIterations)
        #expect(key1 == key2)
    }

    @Test func deriveClientKey_differentPins_differentKeys() async throws {
        let key1 = try await sut.deriveClientKey(pin: "1234", saltHex: validSalt, iterations: validIterations)
        let key2 = try await sut.deriveClientKey(pin: "5678", saltHex: validSalt, iterations: validIterations)
        #expect(key1 != key2)
    }

    @Test func deriveClientKey_differentSalts_differentKeys() async throws {
        let salt2 = "bb" * 32
        let key1 = try await sut.deriveClientKey(pin: "1234", saltHex: validSalt, iterations: validIterations)
        let key2 = try await sut.deriveClientKey(pin: "1234", saltHex: salt2, iterations: validIterations)
        #expect(key1 != key2)
    }

    @Test func deriveClientKey_differentIterations_differentKeys() async throws {
        // Use two valid iteration counts to verify different keys are produced
        let key1 = try await sut.deriveClientKey(
            pin: "1234",
            saltHex: validSalt,
            iterations: CryptoService.minIterations
        )
        let key2 = try await sut.deriveClientKey(
            pin: "1234",
            saltHex: validSalt,
            iterations: CryptoService.minIterations + 1
        )
        #expect(key1 != key2)
    }

    @Test func deriveClientKey_oddLengthSalt_throwsInvalidSalt() async {
        await #expect(throws: CryptoServiceError.invalidSalt) {
            try await sut.deriveClientKey(pin: "1234", saltHex: "abc", iterations: validIterations)
        }
    }

    @Test func deriveClientKey_nonHexSalt_throwsInvalidSalt() async {
        let badSalt = "zz" * 32
        await #expect(throws: CryptoServiceError.invalidSalt) {
            try await sut.deriveClientKey(pin: "1234", saltHex: badSalt, iterations: validIterations)
        }
    }

    @Test func deriveClientKey_longPin_succeeds() async throws {
        let key = try await sut.deriveClientKey(pin: "12345678", saltHex: validSalt, iterations: validIterations)
        #expect(key.count == 64)
    }

    // MARK: - Iteration Bounds Validation

    @Test func deriveClientKey_iterationsBelowMinimum_throwsInvalidIterations() async {
        await #expect(throws: CryptoServiceError.invalidIterations) {
            try await sut.deriveClientKey(pin: "1234", saltHex: validSalt, iterations: CryptoService.minIterations - 1)
        }
    }

    @Test func deriveClientKey_iterationsAboveMaximum_throwsInvalidIterations() async {
        await #expect(throws: CryptoServiceError.invalidIterations) {
            try await sut.deriveClientKey(pin: "1234", saltHex: validSalt, iterations: CryptoService.maxIterations + 1)
        }
    }

    @Test(.timeLimit(.minutes(1))) func deriveClientKey_iterationsAtMaximum_succeeds() async throws {
        // Note: This test is slower due to high iteration count
        let key = try await sut.deriveClientKey(
            pin: "1234",
            saltHex: validSalt,
            iterations: CryptoService.maxIterations
        )
        #expect(key.count == 64)
    }

    @Test func deriveClientKey_typicalProductionIterations_succeeds() async throws {
        // 600k is the typical production value
        let productionIterations = 600_000
        let key = try await sut.deriveClientKey(pin: "1234", saltHex: validSalt, iterations: productionIterations)
        #expect(key.count == 64)
    }
}

// MARK: - String repeat helper

private func * (lhs: String, rhs: Int) -> String {
    String(repeating: lhs, count: rhs)
}
