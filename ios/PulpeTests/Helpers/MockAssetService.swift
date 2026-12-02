import Foundation
@testable import Pulpe

/// Test double for `AssetServicing`. `@MainActor` so call counts are readable synchronously
/// from the `@MainActor` store tests. `hold…` flags suspend a call until `release()`.
@MainActor
final class MockAssetService: AssetServicing {
    var stubbedNetWorth = TestDataFactory.makeNetWorth()
    var stubbedCategory = AssetCategoryRecord(id: "new-category", name: "Starter")
    /// When set, `create` throws it after the category step.
    var createError: Error?
    var snapshotsError: Error?
    var updateError: Error?
    var getNetWorthError: Error?
    var holdGetNetWorth = false
    var holdCreateCategory = false
    /// History pages by the cursor that asks for them (`nil` = first page).
    var stubbedHistory: [String?: AssetHistory] = [:]
    var getHistoryError: Error?
    var holdGetHistory = false
    var stubbedImpact = AssetBudgetImpact(
        movementCount: 0, firstMonth: nil, lastMonth: nil,
        currentMonth: BudgetPeriod(month: 11, year: 2026), available: nil
    )
    var budgetImpactError: Error?
    private(set) var impactRequests: [Bool] = []

    private(set) var getNetWorthCallCount = 0
    private(set) var createCallCount = 0
    private(set) var createCategoryCallCount = 0
    private(set) var lastCreate: AssetCreate?
    private(set) var updates: [String: AssetUpdate] = [:]
    private(set) var calls: [String] = []
    private(set) var createdTransfers: [AssetTransferCreate] = []
    private(set) var updatedTransfers: [String: AssetTransferUpdate] = [:]
    private(set) var deletedTransferIds: [String] = []
    var transferError: Error?
    private(set) var snapshotItems: [AssetSnapshotItem] = []
    private(set) var historyCursors: [String?] = []
    private(set) var didEnterHold = false
    private var heldContinuation: CheckedContinuation<Void, Never>?

    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }

    private func hold() async {
        didEnterHold = true
        await withCheckedContinuation { heldContinuation = $0 }
    }

    private static func record(id: String = "a1") -> AssetRecord {
        AssetRecord(
            id: id, categoryId: "c1", name: "UBS", currency: .chf,
            direction: .own, inPulpe: false, archivedAt: nil
        )
    }

    func getNetWorth() async throws -> NetWorth {
        getNetWorthCallCount += 1
        calls.append("get")
        if holdGetNetWorth { await hold() }
        if let getNetWorthError { throw getNetWorthError }
        return stubbedNetWorth
    }

    func getHistory(id: String, cursor: String?) async throws -> AssetHistory {
        historyCursors.append(cursor)
        if holdGetHistory { await hold() }
        if let getHistoryError { throw getHistoryError }
        guard let page = stubbedHistory[cursor] else { throw APIError.assetNotFound }
        return page
    }

    func budgetImpact(id: String, separatedFromBudget: Bool) async throws -> AssetBudgetImpact {
        impactRequests.append(separatedFromBudget)
        if let budgetImpactError { throw budgetImpactError }
        return stubbedImpact
    }

    func create(_ data: AssetCreate) async throws -> AssetRecord {
        createCallCount += 1
        lastCreate = data
        calls.append("create")
        if let createError { throw createError }
        return Self.record()
    }

    func update(id: String, _ data: AssetUpdate) async throws -> AssetRecord {
        calls.append("update")
        if let updateError { throw updateError }
        updates[id] = data
        return Self.record(id: id)
    }

    func delete(id: String) async throws { calls.append("delete") }

    func recordSnapshots(_ data: AssetSnapshotsCreate) async throws -> AssetSnapshotsResult {
        calls.append("snapshots")
        snapshotItems += data.items
        if let snapshotsError { throw snapshotsError }
        return AssetSnapshotsResult(recordedAt: TestDataFactory.fixedDate)
    }

    private static func transfer(id: String = "t1", amount: Decimal = 600) -> AssetTransfer {
        AssetTransfer(
            id: id, fromAssetId: "a1", toAssetId: "a2", amount: amount,
            transferredAt: TestDataFactory.fixedDate, isCreation: false
        )
    }

    func createTransfer(_ data: AssetTransferCreate) async throws -> AssetTransfer {
        calls.append("createTransfer")
        if let transferError { throw transferError }
        createdTransfers.append(data)
        return Self.transfer(amount: data.amount)
    }

    func updateTransfer(id: String, _ data: AssetTransferUpdate) async throws -> AssetTransfer {
        calls.append("updateTransfer")
        if let transferError { throw transferError }
        updatedTransfers[id] = data
        return Self.transfer(id: id)
    }

    func deleteTransfer(id: String) async throws {
        calls.append("deleteTransfer")
        if let transferError { throw transferError }
        deletedTransferIds.append(id)
    }

    func createCategory(_ data: AssetCategoryWrite) async throws -> AssetCategoryRecord {
        createCategoryCallCount += 1
        calls.append("createCategory")
        if holdCreateCategory { await hold() }
        return AssetCategoryRecord(id: stubbedCategory.id, name: data.name)
    }

    func renameCategory(id: String, _ data: AssetCategoryWrite) async throws -> AssetCategoryRecord {
        calls.append("renameCategory")
        return AssetCategoryRecord(id: id, name: data.name)
    }
}
