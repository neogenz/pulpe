enum BudgetListRefreshPolicy {
    static func shouldLoadAfterTabChange(from oldTab: Tab, to newTab: Tab, pathCount: Int) -> Bool {
        oldTab != .budgets && newTab == .budgets && pathCount == 0
    }

    static func shouldLoadAfterPathChange(from oldCount: Int, to newCount: Int, selectedTab: Tab) -> Bool {
        selectedTab == .budgets && oldCount > 0 && newCount == 0
    }

    /// A page pushed on the list hides it, one pushed beside it (`isBesideMonth`) does not.
    static func shouldLoadAfterInvalidation(selectedTab: Tab, pathCount: Int, isBesideMonth: Bool) -> Bool {
        selectedTab == .budgets && (isBesideMonth || pathCount == 0)
    }
}
