@testable import Pulpe
import Testing

struct BudgetListRefreshPolicyTests {
    @Test
    func navigationRefreshPolicy_onlyAcceptsVisibleReturnsToRoot() {
        #expect(BudgetListRefreshPolicy.shouldLoadAfterTabChange(
            from: .currentMonth,
            to: .budgets,
            pathCount: 0, isBesideMonth: false
        ))
        #expect(!BudgetListRefreshPolicy.shouldLoadAfterTabChange(
            from: .budgets,
            to: .currentMonth,
            pathCount: 0, isBesideMonth: false
        ))
        #expect(!BudgetListRefreshPolicy.shouldLoadAfterTabChange(
            from: .currentMonth,
            to: .budgets,
            pathCount: 1, isBesideMonth: false
        ))
        #expect(BudgetListRefreshPolicy.shouldLoadAfterTabChange(
            from: .currentMonth,
            to: .budgets,
            pathCount: 1, isBesideMonth: true
        ))

        #expect(BudgetListRefreshPolicy.shouldLoadAfterPathChange(from: 1, to: 0, selectedTab: .budgets))
        #expect(!BudgetListRefreshPolicy.shouldLoadAfterPathChange(from: 1, to: 0, selectedTab: .currentMonth))
        #expect(!BudgetListRefreshPolicy.shouldLoadAfterPathChange(from: 0, to: 1, selectedTab: .budgets))
        #expect(!BudgetListRefreshPolicy.shouldLoadAfterPathChange(from: 1, to: 2, selectedTab: .budgets))
    }

    @Test
    func invalidation_reloadsTheListOnlyWhileItIsOnScreen() {
        func loads(_ tab: Tab, pathCount: Int, isBesideMonth: Bool) -> Bool {
            BudgetListRefreshPolicy.shouldLoadAfterInvalidation(
                selectedTab: tab, pathCount: pathCount, isBesideMonth: isBesideMonth
            )
        }
        #expect(loads(.budgets, pathCount: 0, isBesideMonth: false))
        #expect(!loads(.budgets, pathCount: 1, isBesideMonth: false))
        // The open Duo: « Report de novembre » is pushed beside the list, which still shows.
        #expect(loads(.budgets, pathCount: 1, isBesideMonth: true))
        #expect(!loads(.currentMonth, pathCount: 0, isBesideMonth: true))
    }
}
