import Foundation
@testable import Pulpe
import Testing

/// Navigation seam for pushing a linked savings goal from a saving prévision's
/// detail (PUL-12). The router is the sole writer of `appState.budgetPath`
/// inside the BudgetDetails feature, so the goal push flows through it.
@MainActor
@Suite("BudgetDetailsRouter savings goal push")
struct BudgetDetailsRouterTests {
    private func makeGoal(id: String = "goal-1", name: String = "Maison") -> SavingsGoal {
        SavingsGoal(
            id: id,
            userId: "user-1",
            name: name,
            targetAmount: 50000,
            targetDate: "2099-01-01",
            status: .active,
            createdAt: Date(timeIntervalSince1970: 0),
            updatedAt: Date(timeIntervalSince1970: 0)
        )
    }

    @Test func pushSavingsGoal_appendsGoalDetailToBudgetPath() {
        let appState = AppState()
        appState.selectedTab = .budgets
        let router = BudgetDetailsRouter()
        router.bind(to: appState)

        router.pushSavingsGoal(makeGoal())

        #expect(appState.budgetPath.count == 1)
    }

    /// The budget detail is also reachable from the accueil. Pushing from there onto the
    /// budgets stack sent the row to a screen nobody was looking at, and left the visible
    /// back button pointing at the budget list instead of the accueil.
    @Test func pushSavingsGoal_fromCurrentMonth_staysOnTheCurrentMonthStack() {
        let appState = AppState()
        appState.selectedTab = .currentMonth
        let router = BudgetDetailsRouter()
        router.bind(to: appState)

        router.pushSavingsGoal(makeGoal())

        #expect(appState.currentMonthPath.count == 1)
        #expect(appState.budgetPath.isEmpty)
    }

    // MARK: - Withdrawal → its budget (PUL-329)

    /// A withdrawal listed on a goal leads to the budget that received it, and
    /// pushes onto the stack the user is looking at — switching tabs would drop
    /// them into the budgets section with a back button pointing at a list they
    /// never opened. One entry, so one Back returns to the goal: the destination
    /// used to carry the funded transaction's id as well, and landing on the
    /// budget then pushed that transaction's editor on top of it.
    @Test func withdrawalDestination_pushesTheBudgetAloneOntoTheStackInView() {
        let appState = AppState()
        appState.selectedTab = .savingsGoals

        appState.pushOnActiveStack(BudgetDestination.details(budgetId: "budget-1"))

        #expect(appState.savingsGoalsPath.count == 1)
        #expect(appState.budgetPath.isEmpty)
    }

    @Test func popToRoot_unwindsTheStackTheDetailWasOpenedFrom() {
        let appState = AppState()
        appState.selectedTab = .currentMonth
        let router = BudgetDetailsRouter()
        router.bind(to: appState)
        router.pushSavingsGoal(makeGoal())

        router.popToRoot()

        #expect(appState.currentMonthPath.isEmpty)
        #expect(appState.budgetPath.isEmpty)
    }

    // MARK: - Two months on one stack

    @Test func pushMonth_addsOneEntryToTheStackInView() {
        let appState = AppState()
        appState.selectedTab = .currentMonth
        let router = BudgetDetailsRouter()
        router.bind(to: appState)

        router.pushMonth("november")

        #expect(appState.currentMonthPath.count == 1)
        #expect(appState.budgetPath.isEmpty)
    }

    /// SwiftUI resolves a line with the destination of the lowest month on the stack: the route
    /// itself has to say which month it was opened from.
    @Test func lineRoute_keepsTheMonthItWasOpenedFrom() {
        let december = page("december")

        #expect(BudgetLinePushRoute.lineDetail(lineId: "rent", page: december)
            == .lineDetail(lineId: "rent", page: december))
        #expect(BudgetLinePushRoute.lineDetail(lineId: "rent", page: december)
            != .lineDetail(lineId: "rent", page: page("november")))
    }

    @Test func takeSheet_movesTheAskedSheetToThePageAndOnlyOnce() {
        let tab = BudgetDetailsRouter()
        let page = BudgetDetailsRouter()
        tab.present(.realizedBalance)

        page.takeSheet(from: tab, for: "november")

        #expect(page.sheet?.id == "realizedBalance")
        #expect(tab.sheet == nil)

        page.dismissSheet()
        page.takeSheet(from: tab, for: "november")
        #expect(page.sheet == nil)
    }

    @Test func takeSheet_leavesAWithdrawalToTheMonthItWasAskedFor() {
        let tab = BudgetDetailsRouter()
        let page = BudgetDetailsRouter()
        let prefill = SavingsWithdrawalPrefill(budgetId: "december", anchorMonth: 12, anchorYear: 2026)
        tab.present(.savingsWithdrawal(prefill))

        page.takeSheet(from: tab, for: "november")
        #expect(page.sheet == nil)

        page.takeSheet(from: tab, for: "december")
        #expect(page.sheet != nil)
    }

    // MARK: - Folding the Duo

    /// Folding and unfolding rebuild the page of the month shown, with a new router.
    @Test func keepSheet_reopensOnTheRebuiltPageOfTheSameMonth() {
        let tab = BudgetDetailsRouter()
        let unfolded = loadedPage("december")
        tab.keepSheet(on: unfolded, isBesideList: true)
        unfolded.router.present(.realizedBalance)

        let folded = loadedPage("december")
        tab.keepSheet(on: folded, isBesideList: false)
        #expect(folded.router.sheet?.id == "realizedBalance")

        // Closed on the folded page, it stays closed once unfolded again.
        folded.router.dismissSheet()
        let unfoldedAgain = loadedPage("december")
        tab.keepSheet(on: unfoldedAgain, isBesideList: true)
        #expect(unfoldedAgain.router.sheet == nil)
    }

    @Test func keepSheet_leavesAnotherMonthAndAPushedPageAlone() {
        let tab = BudgetDetailsRouter()
        let november = loadedPage("november")
        tab.keepSheet(on: november, isBesideList: false)
        november.router.present(.realizedBalance)

        let december = loadedPage("december")
        tab.keepSheet(on: december, isBesideList: true)
        #expect(december.router.sheet == nil)

        // The same month pushed again without folding opens on its own router.
        december.router.present(.realizedBalance)
        let again = loadedPage("december")
        tab.keepSheet(on: again, isBesideList: true)
        #expect(again.router.sheet == nil)
    }

    /// Thirty seconds on a page empty its cache: the rebuilt one starts without its month.
    @Test func keepSheet_waitsForTheRebuiltPageToHoldItsMonth() {
        let budgetId = "fold-uncached"
        defer { BudgetDetailCache.shared.invalidate(budgetId: budgetId) }
        let tab = BudgetDetailsRouter()
        let unfolded = loadedPage(budgetId)
        tab.keepSheet(on: unfolded, isBesideList: true)
        unfolded.router.present(.movement(lineId: "groceries", transactionId: nil))

        BudgetDetailCache.shared.invalidate(budgetId: budgetId)
        let folded = page(budgetId)
        tab.keepSheet(on: folded, isBesideList: false)
        #expect(folded.router.sheet == nil)

        load(folded)
        tab.keepSheet(on: folded, isBesideList: false)
        #expect(folded.router.sheet?.id == unfolded.router.sheet?.id)
        #expect(folded.router.sheet != nil)
    }

    /// Folded then unfolded again before the month is there.
    @Test func keepSheet_followsTwoFoldsMadeBeforeTheMonthIsLoaded() {
        let budgetId = "fold-twice"
        defer { BudgetDetailCache.shared.invalidate(budgetId: budgetId) }
        let tab = BudgetDetailsRouter()
        let unfolded = loadedPage(budgetId)
        tab.keepSheet(on: unfolded, isBesideList: true)
        unfolded.router.present(.realizedBalance)

        BudgetDetailCache.shared.invalidate(budgetId: budgetId)
        tab.keepSheet(on: page(budgetId), isBesideList: false)
        let unfoldedAgain = page(budgetId)
        tab.keepSheet(on: unfoldedAgain, isBesideList: true)
        #expect(unfoldedAgain.router.sheet == nil)

        load(unfoldedAgain)
        tab.keepSheet(on: unfoldedAgain, isBesideList: true)
        #expect(unfoldedAgain.router.sheet?.id == "realizedBalance")
    }

    /// Folded, back to the list before the month is there, then the same month opened again.
    @Test func keepSheet_forgetsASheetWhoseMonthWasLeftBeforeItLoaded() {
        let budgetId = "fold-then-list"
        defer { BudgetDetailCache.shared.invalidate(budgetId: budgetId) }
        let tab = BudgetDetailsRouter()
        let unfolded = loadedPage(budgetId)
        tab.keepSheet(on: unfolded, isBesideList: true)
        unfolded.router.present(.realizedBalance)

        BudgetDetailCache.shared.invalidate(budgetId: budgetId)
        tab.keepSheet(on: page(budgetId), isBesideList: false)
        let reopened = page(budgetId)
        tab.keepSheet(on: reopened, isBesideList: false)
        load(reopened)
        tab.keepSheet(on: reopened, isBesideList: false)
        #expect(reopened.router.sheet == nil)
    }

    private func loadedPage(_ budgetId: String) -> BudgetMonthContext {
        let month = page(budgetId)
        load(month)
        return month
    }

    private func load(_ month: BudgetMonthContext) {
        let store = month.coordinator.dataStore
        store.applyDetails(
            BudgetDetails(
                budget: TestDataFactory.createBudget(id: store.budgetId), transactions: [], budgetLines: []
            ),
            ifGenerationMatches: store.mutationGeneration
        )
    }

    private func page(_ budgetId: String) -> BudgetMonthContext {
        let coordinator = BudgetDetailsCoordinator(budgetId: budgetId)
        return BudgetMonthContext(
            coordinator: coordinator,
            projector: BudgetDetailsProjector(
                dataStore: coordinator.dataStore,
                filtersStore: coordinator.filtersStore,
                syncStore: coordinator.syncStore
            ),
            router: BudgetDetailsRouter()
        )
    }
}
