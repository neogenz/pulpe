import Foundation
@testable import Pulpe
import Testing

@MainActor
struct AssetStoreTests {
    private func makeCreate() -> AssetCreate {
        AssetCreate(name: "UBS", categoryId: "", currency: .chf, direction: .own, inPulpe: false, value: 10)
    }

    @Test func loadIfNeeded_secondCallInsideTTL_readsOnce() async {
        let service = MockAssetService()
        let store = AssetStore(service: service)

        await store.loadIfNeeded()
        await store.loadIfNeeded()

        #expect(service.getNetWorthCallCount == 1)
        #expect(store.netWorth == service.stubbedNetWorth)
        #expect(store.hasLoadedOnce)
    }

    /// The reconciliation gate refreshes on every opening: a failure must not drop the linked rows.
    @Test func forceRefresh_failsAfterALoad_keepsTheEarlierAssets() async {
        let service = MockAssetService()
        let store = AssetStore(service: service)
        await store.forceRefresh()

        service.getNetWorthError = APIError.networkError(URLError(.notConnectedToInternet))
        await store.forceRefresh()

        #expect(store.error != nil)
        #expect(!store.hasError)
        #expect(!store.activeAssets.isEmpty)
        #expect(store.netWorth == service.stubbedNetWorth)
    }

    @Test func separatedAccounts_failsAfterALoad_returnsNil() async {
        let service = MockAssetService()
        let store = AssetStore(service: service)
        #expect(await store.separatedAccounts(currency: .chf) != nil)

        service.getNetWorthError = APIError.networkError(URLError(.notConnectedToInternet))

        #expect(await store.separatedAccounts(currency: .chf) == nil)
    }

    @Test func forceRefresh_failsWithNothingLoaded_hasError() async {
        let service = MockAssetService()
        service.getNetWorthError = APIError.networkError(URLError(.notConnectedToInternet))
        let store = AssetStore(service: service)

        await store.forceRefresh()

        #expect(store.hasError)
        #expect(store.activeAssets.isEmpty)
    }

    private func saveCountingMutations(_ edit: AssetEdit) async throws -> Int {
        let store = AssetStore(service: MockAssetService())
        var mutations = 0
        store.onBudgetDataMutation = { mutations += 1 }
        try await store.save(id: "a1", edit)
        return mutations
    }

    @Test func save_aSideChange_tellsTheBudgetDataChanged() async throws {
        var updates = AssetUpdate()
        updates.separatedFromBudget = true

        #expect(try await saveCountingMutations(AssetEdit(updates: updates)) == 1)
    }

    @Test func save_aRename_tellsTheBudgetDataChanged() async throws {
        var updates = AssetUpdate()
        updates.name = "Nouveau nom"

        #expect(try await saveCountingMutations(AssetEdit(updates: updates)) == 1)
    }

    @Test func delete_tellsTheBudgetDataChanged() async throws {
        let store = AssetStore(service: MockAssetService())
        var mutations = 0
        store.onBudgetDataMutation = { mutations += 1 }

        try await store.delete(id: "a1")

        #expect(mutations == 1)
        #expect(store.budgetMutationVersion == 1)
    }

    @Test func createCrossSideTransfer_tellsTheBudgetDataChanged() async throws {
        let store = AssetStore(
            service: MockAssetService(),
            createTransaction: { _ in TestDataFactory.createTransaction(kind: .saving) }
        )
        var mutations = 0
        store.onBudgetDataMutation = { mutations += 1 }

        try await store.createCrossSideTransfer(
            TransactionCreate(
                budgetId: "budget-nov", name: "Virement vers Chantier Dupont", amount: 4500, kind: .saving
            )
        )

        #expect(mutations == 1)
        #expect(store.budgetMutationVersion == 1)
    }

    @Test func budgetImpact_isReadEachTime_neverCached() async throws {
        let service = MockAssetService()
        let store = AssetStore(service: service)

        _ = try await store.budgetImpact(id: "a1", separatedFromBudget: true)
        _ = try await store.budgetImpact(id: "a1", separatedFromBudget: false)

        #expect(service.impactRequests == [true, false])
    }

    @Test func create_starterCategory_createsCategoryThenAssetThenRefetches() async throws {
        let service = MockAssetService()
        let store = AssetStore(service: service)

        try await store.create(makeCreate(), category: .starter(name: "Comptes"))

        #expect(service.calls == ["createCategory", "create", "get"])
        #expect(service.lastCreate?.categoryId == "new-category")
    }

    @Test("PUL-393: the funding account is copied into the body the service gets")
    func create_sendsFundedFromAssetId() async throws {
        let service = MockAssetService()
        let store = AssetStore(service: service)
        var funded = makeCreate()
        funded.fundedFromAssetId = "compte-courant"

        try await store.create(funded, category: .existing(id: "c9"))

        #expect(service.lastCreate?.fundedFromAssetId == "compte-courant")
    }

    @Test("PUL-393: the link and the answer reach the service, and only « Oui » tells the budget")
    func create_budgetAnswer_notifiesOnlyOnYes() async throws {
        let service = MockAssetService()
        let store = AssetStore(service: service)
        var mutations = 0
        store.onBudgetDataMutation = { mutations += 1 }
        var create = makeCreate()
        create.holdingAccountId = "compte-courant"

        try await store.create(create, category: .existing(id: "c9"))
        create.fundedFromBudget = false
        try await store.create(create, category: .existing(id: "c9"))
        #expect(mutations == 0)
        #expect(service.lastCreate?.holdingAccountId == "compte-courant")
        #expect(service.lastCreate?.fundedFromBudget == false)

        create.fundedFromBudget = true
        try await store.create(create, category: .existing(id: "c9"))
        #expect(mutations == 1)
        #expect(service.lastCreate?.fundedFromBudget == true)
    }

    @Test("PUL-393: each transfer write is followed by a refetch")
    func transferWrites_refetchTheAccounts() async throws {
        let service = MockAssetService()
        let store = AssetStore(service: service)

        try await store.createTransfer(AssetTransferCreate(fromAssetId: "a1", toAssetId: "a2", amount: 600))
        try await store.updateTransfer(id: "t1", AssetTransferUpdate(amount: 700))
        try await store.deleteTransfer(id: "t1")

        #expect(service.calls == ["createTransfer", "get", "updateTransfer", "get", "deleteTransfer", "get"])
        #expect(service.createdTransfers.first?.amount == 600)
        #expect(service.updatedTransfers["t1"] == AssetTransferUpdate(amount: 700))
        #expect(service.deletedTransferIds == ["t1"])
    }

    @Test("PUL-393: a failed transfer write still refetches and throws")
    func transferWrite_failure_refetchesAndThrows() async {
        let service = MockAssetService()
        service.transferError = APIError.networkError(URLError(.notConnectedToInternet))
        let store = AssetStore(service: service)

        await #expect(throws: APIError.self) { try await store.deleteTransfer(id: "t1") }

        #expect(service.calls == ["deleteTransfer", "get"])
    }

    @Test("PUL-393: the store announces a transfer with its accounts and rates")
    func transferEffect_readsTheLoadedAccounts() async {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: TransferFixtures.book)
        let store = AssetStore(service: service)
        await store.forceRefresh()

        let item = MovementEffect.TransferItem(
            amount: 600, fromAssetId: "compte-courant", toAssetId: "revolut",
            transferredAt: TransferFixtures.now, isCreation: false
        )
        let effect = store.transferEffect(before: nil, after: item)

        #expect(effect?.accounts.map(\.accountId) == ["compte-courant", "revolut"])
    }

    @Test func create_existingCategory_skipsCategoryCreation() async throws {
        let service = MockAssetService()
        let store = AssetStore(service: service)

        try await store.create(makeCreate(), category: .existing(id: "c9"))

        #expect(service.calls == ["create", "get"])
        #expect(service.lastCreate?.categoryId == "c9")
    }

    @Test func create_typeNamedLikeAnExistingOne_reusesIt() async throws {
        let service = MockAssetService()
        let store = AssetStore(service: service)
        await store.forceRefresh()

        try await store.create(makeCreate(), category: .starter(name: "comptes"))

        #expect(service.calls == ["get", "create", "get"])
        #expect(service.lastCreate?.categoryId == "c1")
    }

    @Test func save_valueOnly_recordsASnapshotWithoutPatch() async throws {
        let service = MockAssetService()
        let store = AssetStore(service: service)

        try await store.save(id: "a1", AssetEdit(value: 1500))

        #expect(service.calls == ["snapshots", "get"])
    }

    @Test func save_nameOnly_patchesWithoutSnapshot() async throws {
        let service = MockAssetService()
        let store = AssetStore(service: service)

        try await store.save(id: "a1", AssetEdit(updates: AssetUpdate(name: "UBS")))

        #expect(service.calls == ["update", "get"])
    }

    @Test func save_newTypeAndValue_createsTheTypeThenPatchesThenSnapshots() async throws {
        let service = MockAssetService()
        let store = AssetStore(service: service)

        try await store.save(id: "a1", AssetEdit(category: .starter(name: "Crypto"), value: 20))

        #expect(service.calls == ["createCategory", "update", "snapshots", "get"])
    }

    @Test func create_assetFails_refetchesAndRethrows() async {
        let service = MockAssetService()
        service.createError = APIError.assetCreateFailed
        let store = AssetStore(service: service)

        do {
            try await store.create(makeCreate(), category: .starter(name: "Comptes"))
            Issue.record("Expected a throw")
        } catch let error as APIError {
            if case .assetCreateFailed = error {} else { Issue.record("Wrong error \(error)") }
        } catch {
            Issue.record("Wrong error \(error)")
        }

        #expect(service.calls == ["createCategory", "create", "get"])
        #expect(store.isSaving == false)
    }

    @Test func write_whileAnotherIsInFlight_isDropped() async throws {
        let service = MockAssetService()
        service.holdCreateCategory = true
        let store = AssetStore(service: service)

        let first = Task { try await store.create(makeCreate(), category: .starter(name: "A")) }
        while !service.didEnterHold { await Task.yield() }
        try await store.create(makeCreate(), category: .starter(name: "B"))
        service.release()
        try await first.value

        #expect(service.createCategoryCallCount == 1)
    }

    @Test func reset_whileLoading_discardsTheLateResult() async {
        let service = MockAssetService()
        service.holdGetNetWorth = true
        let store = AssetStore(service: service)

        let load = Task { await store.forceRefresh() }
        while !service.didEnterHold { await Task.yield() }
        store.reset()
        service.release()
        await load.value

        #expect(store.netWorth == nil)
        #expect(store.hasLoadedOnce == false)
        #expect(store.isLoading == false)
    }

    @Test("CA7: the « Compte » list ends with the separated accounts, the default account list leaves them out")
    func accountChoices_groupsTheSeparatedAccounts() async {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(id: "courant", name: "Compte courant"),
            TestDataFactory.makeAsset(id: "chantier", name: "Chantier Dupont", separatedFromBudget: true),
        ])
        let store = AssetStore(service: service)
        await store.forceRefresh()

        let account = store.accountChoices(.account(selectedId: nil))
        #expect(account.own.map(\.id) == ["courant"])
        #expect(account.separated.map(\.id) == ["chantier"])
        #expect(store.accountChoices(.defaultAccount).separated.isEmpty)
    }

    @Test func readHelpers_splitActiveArchivedAndInPulpeAccounts() async {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(id: "own-chf", inPulpe: true),
            TestDataFactory.makeAsset(id: "own-chf-unfollowed"),
            TestDataFactory.makeAsset(id: "own-eur", currency: .eur, inPulpe: true),
            TestDataFactory.makeAsset(id: "debt", direction: .owe, inPulpe: true),
            TestDataFactory.makeAsset(id: "old", inPulpe: true, archivedAt: TestDataFactory.fixedDate),
        ])
        let store = AssetStore(service: service)
        await store.forceRefresh()

        #expect(store.archivedAssets.map(\.id) == ["old"])
        #expect(store.accountChoices(.account(selectedId: nil)).own.map(\.id).contains("old") == false)
        #expect(store.accountChoices(.account(selectedId: "old")).own.map(\.id).contains("old"))
    }
}
