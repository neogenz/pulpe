import Foundation

/// Nothing reads it: the goal page still asks for it to invalidate it, in a file pull request 1039 changes.
/// Goes with those two lines and the `.environment` ones once that pull request is merged.
@Observable @MainActor
final class DashboardStore {
    func invalidateCache() {}
}
