import Foundation
import SwiftUI

/// Source of truth for the BudgetDetails screen's data — current budget,
/// budget lines, transactions, the full month list, adjacent budget ids,
/// cached metrics, and rollover info.
///
/// Owns the cache writes that keep `BudgetDetailCache.shared` in sync after
/// optimistic mutations. Owns every `BudgetFormulas.*` invocation that the
/// projector eventually consumes — the lint rule `no_formula_in_view_body`
/// excludes `State/*.swift` so this is the legitimate home for derivation
/// of metrics, sorted budgets, and display lines.
///
/// Mutated exclusively by `BudgetDetailsCoordinator`; views never write here.
@Observable @MainActor
final class BudgetDataStore {
    // MARK: - Identity

    private(set) var budgetId: String

    // MARK: - Source state

    private(set) var budget: Budget?
    /// The month as stored, both sides of the budget (PUL-389). Writes find their row here.
    private(set) var month = MonthMovements()
    private(set) var allBudgets: [BudgetSparse] = []
    private(set) var previousBudgetId: String?
    private(set) var nextBudgetId: String?

    // MARK: - Caches

    @ObservationIgnored private var sortedBudgetsCache: [BudgetSparse] = []
    @ObservationIgnored private var cachedMetrics: BudgetFormulas.Metrics?
    @ObservationIgnored private var cachedRealizedMetrics: BudgetFormulas.RealizedMetrics?

    // MARK: - Optimistic-mutation generation (PUL-257)

    /// Monotonic counter bumped by every optimistic LOCAL source-state mutation
    /// (and by `prepareNavigation`). A reload captures this BEFORE its network
    /// fetch and re-checks it before applying the server snapshot via
    /// `applyDetails(_:ifGenerationMatches:)`; if a mutation landed mid-flight
    /// the stale snapshot is dropped instead of silently reverting the mutation.
    /// `@ObservationIgnored` — pure bookkeeping, never drives the view.
    @ObservationIgnored private(set) var mutationGeneration: Int = 0

    private func bumpGeneration() { mutationGeneration &+= 1 }

    private let cache: BudgetDetailCache

    init(budgetId: String, cache: BudgetDetailCache = .shared) {
        self.budgetId = budgetId
        self.cache = cache

        // Pre-populate from cache to avoid skeleton on revisit.
        if let cached = cache.get(budgetId: budgetId) {
            self.budget = cached.budget
            self.month = Self.month(of: cached)
            recomputeMetrics()
        }
        if let cachedBudgets = cache.getAllBudgets() {
            self.allBudgets = cachedBudgets
            recomputeSortedBudgets()
            updateAdjacentBudgets()
        }
    }

    // MARK: - Read-only derivations

    var hasPreviousBudget: Bool { previousBudgetId != nil }
    var hasNextBudget: Bool { nextBudgetId != nil }

    /// Pre-sorted, null-safe view of `allBudgets` shared by `pagerMonths` and
    /// `updateAdjacentBudgets`. Recomputed only when `allBudgets` changes —
    /// avoids re-sorting on every body re-eval of the sticky pager.
    var pagerMonths: [BudgetSparse] { sortedBudgetsCache }

    var freeTransactions: [Transaction] { ledgerTransactions.unallocated }

    var reconciliationItems: [CurrentMonthStore.CheckableItem] {
        CurrentMonthStore.uncheckedItems(budgetLines: budgetLines, transactions: transactions)
    }

    var metrics: BudgetFormulas.Metrics {
        cachedMetrics ?? BudgetFormulas.calculateAllMetrics(
            budgetLines: budgetLines,
            transactions: ledgerTransactions,
            rollover: budget?.rollover.orZero ?? 0
        )
    }

    /// Lazy realized metrics — computed on first access and cached.
    /// Invalidate via `invalidateRealizedMetrics()` after mutations.
    var realizedMetrics: BudgetFormulas.RealizedMetrics {
        if let cached = cachedRealizedMetrics { return cached }
        let computed = BudgetFormulas.calculateRealizedMetrics(
            budgetLines: displayBudgetLines,
            transactions: ledgerTransactions,
            rollover: budget?.rollover.orZero ?? 0
        )
        cachedRealizedMetrics = computed
        return computed
    }

    var rolloverInfo: (amount: Decimal, previousBudgetId: String?)? {
        guard let budget, let rollover = budget.rollover, rollover != 0 else {
            return nil
        }
        return (amount: rollover, previousBudgetId: budget.previousBudgetId)
    }

    /// Localized month name of the rollover source budget (e.g. "mars"). Nil
    /// if there is no rollover source or the previous budget hasn't been
    /// loaded yet.
    var previousBudgetMonth: String? {
        guard let previousId = budget?.previousBudgetId,
              let previous = allBudgets.first(where: { $0.id == previousId }),
              let month = previous.month else {
            return nil
        }
        return Formatters.monthNameInText(for: month)
    }

    var displayBudgetLines: [BudgetLine] {
        BudgetFormulas.displayBudgetLines(base: budgetLines, budget: budget)
    }

    // MARK: - Mutations (called by coordinator only)

    func setBudgetId(_ id: String) {
        budgetId = id
    }

    /// Apply fetched details to local state, recompute metrics, and update cache.
    /// Private: external callers must go through `applyDetails(_:ifGenerationMatches:)`
    /// so a reload can never bypass the staleness guard and silently revert an
    /// optimistic mutation (PUL-257).
    private func applyDetails(_ details: BudgetDetails) {
        budget = details.budget
        month = MonthMovements(
            budgetLines: details.budgetLines,
            transactions: details.transactions,
            separated: details.separatedAccounts,
            knownAccounts: month.accountNames
        )
        recomputeMetrics()
        updateAdjacentBudgets()
        cache.store(
            budgetId: budgetId,
            budget: details.budget,
            budgetLines: details.budgetLines,
            transactions: details.transactions,
            separatedAccounts: details.separatedAccounts
        )
    }

    private static func month(
        of cached: BudgetDetailCache.CachedEntry, knownAccounts: [String: String] = [:]
    ) -> MonthMovements {
        MonthMovements(
            budgetLines: cached.budgetLines,
            transactions: cached.transactions,
            separated: cached.separatedAccounts,
            knownAccounts: knownAccounts
        )
    }

    /// A movement filed on a separated account loaded in « Mon patrimoine » leaves the budget side.
    func registerSeparatedAccounts(_ assets: [Asset]) {
        let known = month.knowing(assets)
        guard known != month else { return }
        month = known
        recomputeMetrics()
    }

    /// Apply a server snapshot only if no optimistic local mutation has landed
    /// since `generation` was captured — i.e. the snapshot isn't stale (PUL-257).
    /// Returns `true` when applied, `false` when dropped. Callers capture
    /// `mutationGeneration` before their async fetch and pass it back here so a
    /// reload that finishes after a concurrent mutation can't silently revert it.
    @discardableResult
    func applyDetails(_ details: BudgetDetails, ifGenerationMatches generation: Int) -> Bool {
        guard mutationGeneration == generation else { return false }
        applyDetails(details)
        return true
    }

    func applyAllBudgets(_ budgets: [BudgetSparse]) {
        allBudgets = budgets
        recomputeSortedBudgets()
        updateAdjacentBudgets()
        cache.storeAllBudgets(budgets)
    }

    /// Prepare navigation by swapping `budgetId` synchronously. Pre-populates
    /// from cache if available, otherwise clears stale data so skeleton shows
    /// while loading.
    func prepareNavigation(to id: String) {
        budgetId = id
        if let cached = cache.get(budgetId: id) {
            budget = cached.budget
            month = Self.month(of: cached, knownAccounts: month.accountNames)
            recomputeMetrics()
            updateAdjacentBudgets()
        } else {
            budget = nil
            month = MonthMovements(accountNames: month.accountNames)
            cachedMetrics = nil
            cachedRealizedMetrics = nil
        }
        // Swapping the budget invalidates any in-flight reload of the previous
        // month — bump so its stale snapshot is dropped on arrival (PUL-257).
        bumpGeneration()
    }

    // Budget line collection mutations
    // These take and give rows "as stored" (`storedBudgetLines`): a row lands on its side by its account.
    func appendBudgetLine(_ line: BudgetLine) {
        setBudgetLines(month.storedLines + [line])
    }

    func updateBudgetLine(_ line: BudgetLine) {
        setBudgetLines(month.storedLines.map { $0.id == line.id ? line : $0 })
    }

    func removeBudgetLine(id: String) {
        setBudgetLines(month.storedLines.filter { $0.id != id })
    }

    func setBudgetLines(_ lines: [BudgetLine]) {
        month = month.replacing(lines: lines)
        bumpGeneration()
    }

    // Transaction collection mutations
    func appendTransaction(_ tx: Transaction) {
        setTransactions(month.storedTransactions + [tx])
    }

    func updateTransaction(_ tx: Transaction) {
        setTransactions(month.storedTransactions.map { $0.id == tx.id ? tx : $0 })
    }

    func removeTransaction(id: String) {
        setTransactions(month.storedTransactions.filter { $0.id != id })
    }

    func setTransactions(_ txs: [Transaction]) {
        month = month.replacing(transactions: txs)
        bumpGeneration()
    }

    func setBudget(_ value: Budget?) {
        budget = value
        bumpGeneration()
    }

    // MARK: - Cache + metric helpers

    func recomputeMetrics() {
        let ledger = ledgerTransactions
        cachedMetrics = BudgetFormulas.calculateAllMetrics(
            budgetLines: budgetLines,
            transactions: ledger,
            rollover: budget?.rollover.orZero ?? 0
        )
        cachedRealizedMetrics = BudgetFormulas.calculateRealizedMetrics(
            budgetLines: displayBudgetLines,
            transactions: ledger,
            rollover: budget?.rollover.orZero ?? 0
        )
    }

    func invalidateRealizedMetrics() {
        cachedRealizedMetrics = nil
    }

    /// Fired at the end of every successful `syncCache()` — the single choke
    /// point all mutations go through (loads use `applyDetails` instead). Lets
    /// the coordinator invalidate app-scoped stores (e.g. `BudgetListStore`)
    /// without this State layer knowing about them (PUL-270).
    @ObservationIgnored var onMutation: (@MainActor () -> Void)?
    /// The budget list's last invalidation this month caused itself.
    @ObservationIgnored var ownInvalidation: Int?

    /// Sync current in-memory state to the detail cache so popping back and
    /// re-entering doesn't flash stale data after an optimistic mutation.
    func syncCache() {
        guard let budget else { return }
        cache.store(
            budgetId: budgetId, budget: budget, budgetLines: budgetLines, transactions: transactions,
            separatedAccounts: separatedSections
        )
        onMutation?()
    }

    /// Invalidate cached data for adjacent months so rollover values are
    /// re-fetched when the user navigates to them.
    func invalidateAdjacentCache() {
        if let prevId = previousBudgetId { cache.invalidate(budgetId: prevId) }
        if let nextId = nextBudgetId { cache.invalidate(budgetId: nextId) }
    }

    /// Wipe EVERY budget's detail cache. Used after a cross-month spread, which
    /// restructures N budgets this store doesn't own — each must refetch the
    /// server-authoritative state. Keeps the cache singleton behind the store so
    /// the coordinator never reaches `BudgetDetailCache.shared` directly (Rule 11).
    func invalidateAllCache() {
        cache.invalidateAll()
    }

    /// Drop the current budget id from the cache. Used when prefetched data
    /// is known stale (e.g. after a server reload error path).
    func clearCacheBudgetEntry() {
        cache.invalidate(budgetId: budgetId)
    }

    // MARK: - Private helpers

    /// Recomputes the chronological view of `allBudgets`, dropping entries
    /// with a missing month or year. Call after every assignment to `allBudgets`.
    private func recomputeSortedBudgets() {
        sortedBudgetsCache = allBudgets
            .filter { $0.month != nil && $0.year != nil }
            .sorted { lhs, rhs in
                let lhsYear = lhs.year ?? 0
                let rhsYear = rhs.year ?? 0
                if lhsYear != rhsYear { return lhsYear < rhsYear }
                return (lhs.month ?? 0) < (rhs.month ?? 0)
            }
    }

    private func updateAdjacentBudgets() {
        guard let currentBudget = budget else {
            previousBudgetId = nil
            nextBudgetId = nil
            return
        }

        let sorted = sortedBudgetsCache
        guard let currentIndex = sorted.firstIndex(where: { $0.id == currentBudget.id }) else {
            previousBudgetId = nil
            nextBudgetId = nil
            return
        }

        previousBudgetId = currentIndex > 0 ? sorted[currentIndex - 1].id : nil
        nextBudgetId = currentIndex < sorted.count - 1 ? sorted[currentIndex + 1].id : nil
    }
}
