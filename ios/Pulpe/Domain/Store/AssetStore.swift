import Foundation

/// How a new or moved element picks its Type. A name is created first when no Type carries it,
/// so a Type only exists once an element lands in it (same as the web `resolveAssetCategory`).
enum AssetCategoryChoice: Hashable, Sendable {
    case existing(id: String)
    case starter(name: String)
}

/// What saving an edited element sends: only the parts that changed.
struct AssetEdit: Equatable {
    var updates: AssetUpdate?
    var category: AssetCategoryChoice?
    var value: Decimal?
}

/// Caches `GET /v1/assets` (PUL-366). Writes return records without amounts, so every write
/// is followed by a refetch, also on failure. No amount is computed here: the server owns
/// totals and conversions.
@Observable @MainActor
final class AssetStore: StoreProtocol {
    // MARK: - State

    private(set) var netWorth: NetWorth?
    private(set) var isLoading = false
    private(set) var isSaving = false
    private(set) var error: APIError?

    var hasError: Bool {
        error != nil && netWorth == nil
    }

    // MARK: - Cache Metadata

    private(set) var hasLoadedOnce = false
    private var lastLoadTime: Date?
    private var loadTask: Task<Void, Never>?
    private var loadGeneration = 0

    /// Called after a write that moves movements between the budget and the accounts (a side
    /// change, a deletion), so the months, the dashboard and the templates are read again.
    @ObservationIgnored var onBudgetDataMutation: (@MainActor () -> Void)?
    /// Bumped with each such write: the template screens watch it to read their lines again.
    private(set) var budgetMutationVersion = 0

    // MARK: - Services

    private let service: any AssetServicing
    private let createTransaction: @Sendable (TransactionCreate) async throws -> Transaction

    init(
        service: any AssetServicing = AssetService.shared,
        createTransaction: @escaping @Sendable (TransactionCreate) async throws -> Transaction = {
            try await TransactionService.shared.createTransaction($0)
        }
    ) {
        self.service = service
        self.createTransaction = createTransaction
    }

    // MARK: - Reads

    var activeAssets: [Asset] { (netWorth?.assets ?? []).filter { $0.archivedAt == nil } }
    var archivedAssets: [Asset] { (netWorth?.assets ?? []).filter { $0.archivedAt != nil } }
    var categories: [AssetCategory] { netWorth?.categories ?? [] }
    var totals: NetWorthTotals? { netWorth?.totals }

    /// The lists a form offers, decided by the shared function (PUL-389): no form filters on its own.
    func accountChoices(_ request: AccountListRequest) -> AccountChoices {
        AccountSides.accountChoices(netWorth?.assets ?? [], request: request)
    }

    /// The ledger with the accounts and rates an effect reads. Flag off: the sections only, so a
    /// separated movement never counts, and no account line.
    func informing(_ ledger: MonthLedger, flagEnabled: Bool) -> MonthLedger {
        guard flagEnabled, let netWorth else { return ledger }
        var informed = ledger
        informed.sides = ledger.sides.knowing(
            accounts: netWorth.assets, rates: netWorth.rates, baseCurrency: netWorth.totals.baseCurrency
        )
        return informed
    }

    /// What noting, editing or removing a transfer does to the accounts it touches, from the
    /// accounts and rates loaded (PUL-393).
    func transferEffect(
        before: MovementEffect.TransferItem?, after: MovementEffect.TransferItem?
    ) -> MovementEffect? {
        guard let netWorth else { return nil }
        return MovementEffect.transfer(
            accounts: netWorth.assets, rates: netWorth.rates, baseCurrency: netWorth.totals.baseCurrency,
            before: before, after: after
        )
    }

    /// `id` when it can still be the default account: a separated or archived one reads « Aucun ».
    func offeredDefaultAccountId(_ id: String?) -> String? {
        guard let id,
              AccountSides.isAccountOffered(netWorth?.assets ?? [], request: .defaultAccount, accountId: id)
        else { return nil }
        return id
    }

    /// Name of `accountId` when it is separated from the budget; `nil` otherwise.
    func separatedAccountName(for accountId: String?) -> String? {
        guard let accountId,
              let asset = netWorth?.assets.first(where: { $0.id == accountId }),
              asset.separatedFromBudget
        else { return nil }
        return asset.name
    }

    /// Explicit « hors budget » note for a movement whose primary account is separated.
    func separatedAccountNote(for accountId: String?, kind: TransactionKind, flagEnabled: Bool) -> String? {
        guard flagEnabled, let name = separatedAccountName(for: accountId) else { return nil }
        return MovementImpact.separatedAccountNote(accountName: name, kind: kind)
    }

    // MARK: - Smart Loading (StoreProtocol)

    func loadIfNeeded() async {
        if let lastLoad = lastLoadTime,
           Date().timeIntervalSince(lastLoad) < AppConfiguration.shortCacheValidity {
            return
        }
        await forceRefresh()
    }

    func forceRefresh() async {
        loadTask?.cancel()
        loadGeneration += 1
        let currentGeneration = loadGeneration

        let task = Task(name: "Assets.load") {
            guard loadGeneration == currentGeneration else { return }
            isLoading = true
            error = nil
            defer {
                if loadGeneration == currentGeneration { isLoading = false }
            }

            do {
                let fetched = try await service.getNetWorth()
                try Task.checkCancellation()
                guard loadGeneration == currentGeneration else { return }
                netWorth = fetched
                lastLoadTime = Date()
                hasLoadedOnce = true
            } catch where error.isCancellationOrURLCancellation {
                // Cancelled — keep existing state.
            } catch let apiError as APIError {
                if loadGeneration == currentGeneration { self.error = apiError }
            } catch {
                if loadGeneration == currentGeneration {
                    self.error = .networkError(error)
                }
            }
        }

        loadTask = task
        await task.value
        if loadGeneration == currentGeneration { loadTask = nil }
    }

    func invalidateCache() {
        lastLoadTime = nil
    }

    func reset() {
        loadTask?.cancel()
        loadTask = nil
        loadGeneration += 1
        netWorth = nil
        isLoading = false
        isSaving = false
        hasLoadedOnce = false
        lastLoadTime = nil
        error = nil
        budgetMutationVersion = 0
    }

    // MARK: - Writes

    /// `asset.categoryId` is replaced by the resolved category.
    func create(_ asset: AssetCreate, category: AssetCategoryChoice) async throws {
        try await write {
            let categoryId = try await self.resolve(category)
            _ = try await self.service.create(AssetCreate(
                name: asset.name, categoryId: categoryId, currency: asset.currency,
                direction: asset.direction, inPulpe: asset.inPulpe, value: asset.value,
                separatedFromBudget: asset.separatedFromBudget, fundedFromAssetId: asset.fundedFromAssetId,
                holdingAccountId: asset.holdingAccountId, fundedFromBudget: asset.fundedFromBudget
            ))
            // « Oui » writes a Dépense of the month: the budget reads it again.
            if asset.fundedFromBudget == true { self.notifyBudgetDataMutation() }
        }
    }

    /// Never cached: the figures are the server's, read again at each opening.
    func budgetImpact(id: String, separatedFromBudget: Bool) async throws -> AssetBudgetImpact {
        try await service.budgetImpact(id: id, separatedFromBudget: separatedFromBudget)
    }

    /// The `PATCH` then the snapshot, each only when the edit carries it.
    func save(id: String, _ edit: AssetEdit) async throws {
        try await write {
            var updates = edit.updates ?? AssetUpdate()
            if let category = edit.category { updates.categoryId = try await self.resolve(category) }
            if updates != AssetUpdate() { _ = try await self.service.update(id: id, updates) }
            if updates.separatedFromBudget != nil || updates.name != nil { self.notifyBudgetDataMutation() }
            if let value = edit.value {
                let item = AssetSnapshotItem(assetId: id, value: value)
                _ = try await self.service.recordSnapshots(AssetSnapshotsCreate(items: [item]))
            }
        }
    }

    func setArchived(id: String, _ archived: Bool) async throws {
        try await write { _ = try await self.service.update(id: id, AssetUpdate(archived: archived)) }
    }

    func delete(id: String) async throws {
        try await write {
            try await self.service.delete(id: id)
            self.notifyBudgetDataMutation()
        }
    }

    func recordSnapshots(_ data: AssetSnapshotsCreate) async throws {
        try await write { _ = try await self.service.recordSnapshots(data) }
    }

    /// What a reconciliation leaves in « Mon patrimoine », as one write: the ones now
    /// followed or no longer. No balance is recorded: what I typed is the bank's figure, not the account's.
    func followAccounts(links: [String], unlinks: [String]) async throws {
        try await write {
            for id in links { _ = try await self.service.update(id: id, AssetUpdate(inPulpe: true)) }
            for id in unlinks { _ = try await self.service.update(id: id, AssetUpdate(inPulpe: false)) }
        }
    }

    func createTransfer(_ data: AssetTransferCreate) async throws {
        try await write { _ = try await self.service.createTransfer(data) }
    }

    /// Records a cross-side transfer (`Budget ↔ Séparé`) as a checked free movement and refreshes
    /// both « Mon patrimoine » and every budget store (PUL-396).
    func createCrossSideTransfer(_ data: TransactionCreate) async throws {
        try await write {
            _ = try await self.createTransaction(data)
            self.notifyBudgetDataMutation()
        }
    }

    func updateTransfer(id: String, _ data: AssetTransferUpdate) async throws {
        try await write { _ = try await self.service.updateTransfer(id: id, data) }
    }

    func deleteTransfer(id: String) async throws {
        try await write { try await self.service.deleteTransfer(id: id) }
    }

    func renameCategory(id: String, name: String) async throws {
        try await write { _ = try await self.service.renameCategory(id: id, AssetCategoryWrite(name: name)) }
    }

    // MARK: - Private

    private func notifyBudgetDataMutation() {
        budgetMutationVersion += 1
        onBudgetDataMutation?()
    }

    private func resolve(_ choice: AssetCategoryChoice) async throws -> String {
        switch choice {
        case .existing(let id): return id
        case .starter(let name):
            // A Type no element uses is hidden, never deleted: its name reuses it.
            if let match = categories.first(where: { $0.name.lowercased() == name.lowercased() }) {
                return match.id
            }
            return try await service.createCategory(AssetCategoryWrite(name: name)).id
        }
    }

    /// One write at a time (a second is dropped), then a refetch whatever the outcome: a
    /// failed write may still have created the starter category.
    private func write(_ operation: () async throws -> Void) async throws {
        guard !isSaving else { return }
        isSaving = true
        defer { isSaving = false }
        do {
            try await operation()
        } catch {
            await forceRefresh()
            throw error
        }
        await forceRefresh()
    }
}

extension AssetStore {
    /// The separated accounts with their value now, `nil` when this read failed: a failure keeps the
    /// earlier assets, so only `error` tells it.
    func separatedAccounts(currency: SupportedCurrency) async -> [Asset]? {
        await forceRefresh()
        guard error == nil else { return nil }
        return AccountSides.accountChoices(activeAssets, request: .reconcile(currency: currency)).separated
    }
}
