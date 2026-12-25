import Foundation

/// One cached read of the server, for a store that keeps its result: fresh for
/// `AppConfiguration.shortCacheValidity`, one load at a time, and a load replaced by a newer one
/// or cancelled publishes nothing.
@Observable @MainActor
final class CachedLoader {
    private(set) var isLoading = false
    private(set) var error: APIError?
    private(set) var hasLoadedOnce = false

    private var lastLoadTime: Date?
    private var task: Task<Void, Never>?
    private var generation = 0
    private let taskName: String

    init(taskName: String) {
        self.taskName = taskName
    }

    var isFresh: Bool {
        guard let lastLoadTime else { return false }
        return Date().timeIntervalSince(lastLoadTime) < AppConfiguration.shortCacheValidity
    }

    func refresh<Value>(
        _ fetch: @escaping @MainActor () async throws -> Value,
        apply: @escaping @MainActor (Value) -> Void
    ) async {
        task?.cancel()
        generation += 1
        let current = generation

        let load = Task(name: taskName) {
            guard generation == current else { return }
            isLoading = true
            error = nil
            defer {
                if generation == current { isLoading = false }
            }

            do {
                let value = try await fetch()
                try Task.checkCancellation()
                guard generation == current else { return }
                apply(value)
                lastLoadTime = Date()
                hasLoadedOnce = true
            } catch where error.isCancellationOrURLCancellation {
                // Replaced or cancelled: the store keeps what it had.
            } catch let apiError as APIError {
                if generation == current { self.error = apiError }
            } catch {
                if generation == current { self.error = .networkError(error) }
            }
        }

        task = load
        await load.value
        if generation == current { task = nil }
    }

    /// The next `isFresh` answers no. A running load goes on.
    func invalidate() {
        lastLoadTime = nil
    }

    /// Drops the running load: its answer is ignored.
    func cancel() {
        task?.cancel()
        task = nil
        generation += 1
        isLoading = false
    }

    func reset() {
        cancel()
        error = nil
        hasLoadedOnce = false
        lastLoadTime = nil
    }
}
