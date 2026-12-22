import Foundation

extension ReconcileAccountsFlow {
    /// « Choisir » closes: the gap deducts the chosen accounts as they stand now. With none chosen, nothing moved.
    func finishChoosing(reloadSeparated: () async -> [Asset]?) async {
        guard !chosenSeparated.isEmpty else { return }
        await reloadSeparatedValues(using: reloadSeparated)
    }
}
