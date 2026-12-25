import Foundation

/// The stores and the router of one month page. Two months can sit on the same stack (a month,
/// then the one its report comes from), each with its own.
struct BudgetMonthContext: Hashable {
    let coordinator: BudgetDetailsCoordinator
    let projector: BudgetDetailsProjector
    let router: BudgetDetailsRouter

    static func == (lhs: Self, rhs: Self) -> Bool { lhs.coordinator === rhs.coordinator }

    func hash(into hasher: inout Hasher) { hasher.combine(ObjectIdentifier(coordinator)) }
}

/// Push destinations within `BudgetDetailsView`'s NavigationStack branch.
///
/// Routes are id-based so pushed pages re-resolve their model reactively from
/// the shared source state — when the underlying line or transaction is
/// removed (delete commit, sync), the page auto-pops via `AutoPopView` /
/// `dismiss()` from the empty branch.
enum BudgetLinePushRoute: Hashable {
    /// `page` is the month the line was opened from: SwiftUI resolves every route with the
    /// destination of the lowest month on the stack, which would look the line up in its own.
    case lineDetail(lineId: String, page: BudgetMonthContext)
}
