import Foundation

/// Net-worth API surface (PUL-366). A protocol so stores can be driven by a test double.
protocol AssetServicing: Sendable {
    func getNetWorth() async throws -> NetWorth
    /// One page of an element's history, newest first; `cursor` is the previous page's `nextCursor`.
    func getHistory(id: String, cursor: String?) async throws -> AssetHistory
    /// What changes in the budget when the account takes `separatedFromBudget`; read only (PUL-390).
    func budgetImpact(id: String, separatedFromBudget: Bool) async throws -> AssetBudgetImpact
    func create(_ data: AssetCreate) async throws -> AssetRecord
    func update(id: String, _ data: AssetUpdate) async throws -> AssetRecord
    func delete(id: String) async throws
    func recordSnapshots(_ data: AssetSnapshotsCreate) async throws -> AssetSnapshotsResult
    /// Notes a transfer between two accounts (PUL-393).
    func createTransfer(_ data: AssetTransferCreate) async throws -> AssetTransfer
    func updateTransfer(id: String, _ data: AssetTransferUpdate) async throws -> AssetTransfer
    func deleteTransfer(id: String) async throws
    func createCategory(_ data: AssetCategoryWrite) async throws -> AssetCategoryRecord
    func renameCategory(id: String, _ data: AssetCategoryWrite) async throws -> AssetCategoryRecord
}

actor AssetService: AssetServicing {
    static let shared = AssetService()

    private let apiClient: APIClient

    init(apiClient: APIClient = .shared) {
        self.apiClient = apiClient
    }

    func getNetWorth() async throws -> NetWorth {
        try await apiClient.request(.assets, method: .get)
    }

    func getHistory(id: String, cursor: String?) async throws -> AssetHistory {
        try await apiClient.request(.assetHistory(id: id, cursor: cursor), method: .get)
    }

    func budgetImpact(id: String, separatedFromBudget: Bool) async throws -> AssetBudgetImpact {
        try await apiClient.request(.assetBudgetImpact(id: id, separatedFromBudget: separatedFromBudget), method: .get)
    }

    func create(_ data: AssetCreate) async throws -> AssetRecord {
        try await apiClient.request(.assets, body: data, method: .post)
    }

    func update(id: String, _ data: AssetUpdate) async throws -> AssetRecord {
        try await apiClient.request(.asset(id: id), body: data, method: .patch)
    }

    func delete(id: String) async throws {
        try await apiClient.requestVoid(.asset(id: id), method: .delete)
    }

    func recordSnapshots(_ data: AssetSnapshotsCreate) async throws -> AssetSnapshotsResult {
        try await apiClient.request(.assetSnapshots, body: data, method: .post)
    }

    func createTransfer(_ data: AssetTransferCreate) async throws -> AssetTransfer {
        try await apiClient.request(.assetTransfers, body: data, method: .post)
    }

    func updateTransfer(id: String, _ data: AssetTransferUpdate) async throws -> AssetTransfer {
        try await apiClient.request(.assetTransfer(id: id), body: data, method: .patch)
    }

    func deleteTransfer(id: String) async throws {
        try await apiClient.requestVoid(.assetTransfer(id: id), method: .delete)
    }

    func createCategory(_ data: AssetCategoryWrite) async throws -> AssetCategoryRecord {
        try await apiClient.request(.assetCategories, body: data, method: .post)
    }

    func renameCategory(id: String, _ data: AssetCategoryWrite) async throws -> AssetCategoryRecord {
        try await apiClient.request(.assetCategory(id: id), body: data, method: .patch)
    }
}
