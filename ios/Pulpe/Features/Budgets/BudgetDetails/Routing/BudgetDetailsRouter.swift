import Foundation
import SwiftUI

/// Feature-internal router for the BudgetDetails NavigationStack branch.
///
/// `BudgetDetailsRouter` is a thin facade over `AppState.budgetPath` plus a
/// dedicated sheet slot. Each month page owns one, so a sheet asked for on a month opens on
/// that month's stores and not on the month under it; the tab's own only hands over a sheet
/// asked for before the page was there (`takeSheet(from:for:)`). All push/pop and sheet transitions inside the
/// BudgetDetails feature go through this type. Cross-feature entry points
/// (deep link, BudgetList CTA, CurrentMonth CTA) keep writing to
/// `appState.budgetPath` directly — they are not feature-internal navigation.
@Observable @MainActor
final class BudgetDetailsRouter {
    /// Active sheet, or `nil` if no sheet is presented. Bound to
    /// `BudgetDetailsView.sheet(item:)`.
    var sheet: BudgetDetailDestination?

    /// Weak reference to `AppState` so the router does not extend its
    /// lifetime. Bound by the owning tab via `bind(to:)` once the
    /// environment is available.
    @ObservationIgnored private weak var appState: AppState?

    /// Binds the router to its owning `AppState`. Call once from the tab
    /// shell after the environment is available (e.g. inside `.task`).
    func bind(to appState: AppState) {
        self.appState = appState
    }

    /// The month page last shown under this tab, and whether the months list sat beside it.
    @ObservationIgnored private var lastPage: (month: BudgetMonthContext, isBesideList: Bool)?

    /// The sheet this page opens once its month is loaded.
    @ObservationIgnored private var pendingSheet: BudgetDetailDestination?

    // MARK: - Push

    func push(_ route: BudgetLinePushRoute) {
        // The budget detail is reachable from two sections, so the push goes to whichever
        // stack is on screen — hardcoding the budgets path made a detail opened from the
        // accueil push its lines onto a stack nobody was looking at.
        appState?.pushOnActiveStack(route)
    }

    /// Pushes a savings goal's progression detail onto the on-screen stack (PUL-12).
    /// Cross-feature push from a saving prévision's detail — resolved by the
    /// `SavingsGoalDestination` destination, registered on every tab that can reach a
    /// budget detail.
    func pushSavingsGoal(_ goal: SavingsGoal) {
        appState?.pushOnActiveStack(SavingsGoalDestination.detail(goal))
    }

    /// Pushes a month over the one on screen (« Report de novembre »): back returns to it.
    func pushMonth(_ budgetId: String) {
        appState?.pushOnActiveStack(BudgetDestination.details(budgetId: budgetId))
    }

    func popToRoot() {
        appState?.popActiveStackToRoot()
    }

    // MARK: - Sheet

    func present(_ destination: BudgetDetailDestination) {
        sheet = destination
    }

    /// « À remettre » and « Lisser » from the accueil ask the tab for a sheet, then push the page.
    func takeSheet(from tabRouter: BudgetDetailsRouter, for budgetId: String) {
        guard let asked = tabRouter.sheet else { return }
        if case .savingsWithdrawal(let prefill) = asked, prefill.budgetId != budgetId { return }
        tabRouter.sheet = nil
        sheet = asked
    }

    /// Folding or unfolding the Duo rebuilds the page of the month shown, and its router with it:
    /// the new page opens the sheet the old one had. Not before its month is loaded: opened on an
    /// empty one, « Noter un montant » loses its prévision and files the movement outside it.
    func keepSheet(on month: BudgetMonthContext, isBesideList: Bool) {
        let router = month.router
        if let lastPage, lastPage.isBesideList != isBesideList,
           lastPage.month.coordinator.dataStore.budgetId == month.coordinator.dataStore.budgetId {
            router.pendingSheet = lastPage.month.router.sheet ?? lastPage.month.router.pendingSheet
        }
        lastPage = (month, isBesideList)
        guard month.coordinator.dataStore.budget != nil else { return }
        router.sheet = router.sheet ?? router.pendingSheet
        router.pendingSheet = nil
    }

    func dismissSheet() {
        sheet = nil
    }
}
