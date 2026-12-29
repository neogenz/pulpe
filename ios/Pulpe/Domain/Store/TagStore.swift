import Foundation

@Observable @MainActor
final class TagStore {
    private(set) var tags: [Tag] = []

    var isLoading: Bool { loader.isLoading }
    var error: APIError? { loader.error }
    var hasLoadedOnce: Bool { loader.hasLoadedOnce }

    var hasError: Bool {
        error != nil && tags.isEmpty
    }

    var namesById: [String: String] {
        Dictionary(uniqueKeysWithValues: tags.map { ($0.id, $0.name) })
    }

    private let loader = CachedLoader(taskName: "Tags.load")
    private var sessionGeneration = 0
    private let service: any TagServicing

    init(service: any TagServicing = TagService.shared) {
        self.service = service
    }

    func loadIfNeeded() async {
        guard !loader.isFresh else { return }
        await forceRefresh()
    }

    func loadIfNeeded(for referencedIds: Set<String>) async {
        guard !referencedIds.isEmpty else { return }
        let knownIds = Set(tags.map(\.id))
        guard !referencedIds.isSubset(of: knownIds) else { return }
        await forceRefresh()
    }

    func forceRefresh() async {
        await loader.refresh {
            try await self.service.getAll()
        } apply: {
            self.tags = $0.sortedForDisplay()
        }
    }

    @discardableResult
    func create(name: String) async throws -> Tag {
        let generation = sessionGeneration
        let created = try await service.create(TagCreate(name: name))
        guard sessionGeneration == generation else { throw CancellationError() }
        loader.cancel()
        tags = (tags.filter { $0.id != created.id } + [created]).sortedForDisplay()
        return created
    }

    func invalidateCache() {
        loader.invalidate()
    }

    func reset() {
        loader.reset()
        sessionGeneration += 1
        tags = []
    }
}

private extension Array where Element == Tag {
    func sortedForDisplay() -> [Tag] {
        sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }
}
