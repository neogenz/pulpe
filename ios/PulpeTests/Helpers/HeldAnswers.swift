import Foundation

/// Server answers the test releases one by one, by row id.
@MainActor
final class HeldAnswers {
    private var waiting: [String: CheckedContinuation<Void, Error>] = [:]

    func hold(_ id: String) async throws {
        try await withCheckedThrowingContinuation { waiting[id] = $0 }
    }

    func isHolding(_ ids: String...) -> Bool { ids.allSatisfy { waiting[$0] != nil } }
    func succeed(_ id: String) { waiting.removeValue(forKey: id)?.resume() }
    func fail(_ id: String) { waiting.removeValue(forKey: id)?.resume(throwing: URLError(.notConnectedToInternet)) }
}
