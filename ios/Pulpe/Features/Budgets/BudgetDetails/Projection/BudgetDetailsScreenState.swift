import Foundation

/// Pre-shaped, immutable, indexed snapshot of the BudgetDetails screen.
///
/// Built by `BudgetDetailsProjector.project(...)` from the source state held
/// by `BudgetDetailsViewModel`. The view reads ONLY this DTO — no `.filter`,
/// `.sorted`, `.map` or `BudgetFormulas.*` runs in any view body.
///
/// All collection-shaping happens once per source-state change (driven by
/// Swift Observation tracking), not per body re-eval.
///
/// **Sendable note** — most nested types (`BudgetLine`, `Transaction`,
/// `BudgetFormulas.Metrics`, `BudgetFormulas.Consumption`, the filter enums,
/// `TransactionKind`) already conform to `Sendable`. The screen state itself
/// is owned by a `@MainActor`-bound projector, so cross-isolation hops are
/// avoided in practice. We declare `Equatable` (cheap, lets the projector
/// short-circuit re-publish on identical projections) and skip `Sendable`
/// because nothing crosses an isolation boundary.
struct BudgetDetailsScreenState: Equatable {
    /// Budget id this screen state describes. Diverges from a stale projection
    /// during a month switch — views key animations off this so transitions
    /// don't replay between adjacent months.
    let budgetId: String

    /// Localized "Mois Année" header shown in the navigation title. Empty when
    /// the underlying budget hasn't loaded yet.
    let monthYear: String

    /// What the page renders. One case per branch of the body's `switch`, so
    /// no combination of store state can leave the page without a view: a
    /// budget on screen is `.loaded` even while it refreshes or after a stale
    /// error; an error with nothing to show is `.failed`; everything else,
    /// "not started" included, is `.loading`.
    enum Content: Equatable {
        case loading
        case failed
        case loaded
    }

    let content: Content

    /// `!dataStore.allBudgets.isEmpty`. Drives the "skip the full load when
    /// the pager already has all months" path inside `.task(id:)`.
    let hasAllBudgets: Bool

    let hero: HeroState
    let rollover: RolloverInfo?

    /// Sections in canonical order (income → saving → expense), each with its unplanned
    /// movements. Empty kinds are dropped so the view never renders a header without rows.
    let sections: [Section]

    /// One section per separated account, after the budget's own (PUL-389): its rows pass the same
    /// pointed filter and search, its totals ignore them.
    let separated: [SeparatedSection]

    /// Free (unallocated) transactions matching the current checked + search
    /// filters, in source order. Also listed inside `sections`, by kind.
    let free: [FreeTransactionItem]

    let kindCounts: BudgetLineKindCounts
    let checkedCounts: CheckedFilterCounts

    /// An overrun on the budget side only: « Rattraper le dépassement » ignores separated accounts (CA29).
    let canCatchUp: Bool
    let pagerMonths: [PagerMonth]

    let typeFilter: BudgetLineKindFilter
    let checkedFilter: CheckedFilterOption
    let isShowingOnlyUnchecked: Bool

    /// `dataStore.hasNextMonthBudget` (PUL-22, CA5). Hoisted into the DTO so the
    /// view gates the postpone affordance without reaching into the data store.
    let canPostpone: Bool

    /// `dataStore.nextMonthLabel` — localized next-month name for the postpone
    /// confirmation / menu copy. Routed through the DTO for the same reason.
    let nextMonthLabel: String?

    /// True when the user has the "À pointer" filter active, search is empty,
    /// nothing is left to point AND there were items to begin with — i.e. the
    /// "Tout est pointé" empty state should render.
    let canShowEmptyChecked: Bool

    /// True when « Dépassées » is on, search is empty, the month has prévisions
    /// and none of them overruns: the « Plus rien ne dépasse » state renders.
    let canShowEmptyOver: Bool

    /// O(1) lookup so `BudgetLineDetailPage` (or any other consumer) can grab
    /// a precomputed consumption for any line in the current source state,
    /// even ones currently filtered out.
    let consumptionByLineId: [String: BudgetFormulas.Consumption]

    /// O(1) lookup of every line in the current source state, keyed by id.
    /// Symmetric with `transactionsByLineId` — lets `BudgetLineDetailPage`
    /// resolve `BudgetLine` from the projection without touching the data
    /// store directly.
    let lineById: [String: BudgetLine]

    /// Transactions grouped by parent budget line, pre-sorted newest-first.
    /// Drives `BudgetLineDetailPage` without calling `.filter`/`.sorted` in
    /// the view body.
    let transactionsByLineId: [String: [Transaction]]

    /// Tag ids referenced by any line or transaction in the current budget.
    /// Drives catalog refreshes when a reload introduces an unknown tag.
    let referencedTagIds: Set<String>

    /// Cheap value that changes if-and-only-if any item's `isChecked` flag
    /// flips. Used as the `value:` of the list-level `.animation(_:value:)`
    /// modifier so the animation does not allocate per body re-eval.
    let checkedTickHash: Int

    // MARK: - Empty (used as the projector seed before the first project pass)

    static let empty = BudgetDetailsScreenState(
        budgetId: "",
        monthYear: "",
        content: .loading,
        hasAllBudgets: false,
        hero: HeroState.empty,
        rollover: nil,
        sections: [],
        separated: [],
        free: [],
        kindCounts: .zero,
        checkedCounts: .zero,
        canCatchUp: false,
        pagerMonths: [],
        typeFilter: .all,
        checkedFilter: .unchecked,
        isShowingOnlyUnchecked: true,
        canPostpone: false,
        nextMonthLabel: nil,
        canShowEmptyChecked: false,
        canShowEmptyOver: false,
        consumptionByLineId: [:],
        lineById: [:],
        transactionsByLineId: [:],
        referencedTagIds: [],
        checkedTickHash: 0
    )

    // MARK: - Nested

    /// Hero block payload. Carries `month` / `year` (not `timeElapsedPercentage`)
    /// so the projector stays independent of `UserSettingsStore.payDayOfMonth`
    /// — the view computes the elapsed percentage itself from the env-injected
    /// pay day, which keeps the projection layer pure of user-settings reads.
    struct HeroState: Equatable {
        let metrics: BudgetFormulas.Metrics
        /// Expenses beyond their forecasts plus those filed on none: the gauge's ochre end.
        var overrun: Decimal = 0
        /// Calendar month the budget covers, when known.
        let month: Int?
        /// Calendar year the budget covers, when known.
        let year: Int?

        static let empty = HeroState(
            metrics: BudgetFormulas.Metrics(
                totalIncome: 0,
                totalExpenses: 0,
                totalSavings: 0,
                available: 0,
                endingBalance: 0,
                remaining: 0,
                rollover: 0
            ),
            month: nil,
            year: nil
        )
    }

    struct RolloverInfo: Equatable {
        let amount: Decimal
        let previousBudgetId: String?
        let previousBudgetMonth: String?
    }

    /// The one disc the checking tip's arrow lands on: the first line still to point,
    /// in display order. One anchor per tip, or TipKit pops a popover on every row.
    var checkingTipLineId: String? { Self.checkingTipLineId(in: sections) }

    static func checkingTipLineId(in sections: [Section]) -> String? {
        sections.lazy
            .flatMap(\.items)
            .first { !$0.line.isChecked && !$0.line.isVirtualRollover && !$0.line.isPlannedSavingsWithdrawal }?
            .line.id
    }

    struct Section: Identifiable, Equatable {
        let kind: TransactionKind
        let items: [LineItem]
        /// Movements of this kind filed on no forecast, listed after the forecasts (V2 `Imprévu`).
        var free: [FreeTransactionItem] = []
        /// What the header states on the right: max(planned, spent) of each forecast plus the
        /// unplanned movements. An overspent expense row shows its forecast (V2 board), so the
        /// rows of such a section add up to less than this total.
        var total: Decimal = 0
        var id: TransactionKind { kind }
    }

    /// A separated account's movements for the month. `income` and `expenses` are the section's
    /// totals, a prévision counted at the larger of its amount and its movements.
    struct SeparatedSection: Identifiable, Equatable {
        let accountId: String
        let name: String
        let items: [LineItem]
        let free: [FreeTransactionItem]
        let income: Decimal
        let expenses: Decimal
        var id: String { accountId }
    }

    struct LineItem: Identifiable, Equatable {
        let line: BudgetLine
        let consumption: BudgetFormulas.Consumption
        let isSyncing: Bool
        var id: String { line.id }
    }

    struct FreeTransactionItem: Identifiable, Equatable {
        let transaction: Transaction
        let isSyncing: Bool
        var id: String { transaction.id }
    }

    struct PagerMonth: Identifiable, Equatable {
        let id: String
        let month: Int
        let year: Int
    }
}
