import SwiftUI

// MARK: - Navigation Destinations

enum BudgetDestination: Hashable {
    case details(budgetId: String)
}

/// Pages the accueil pushes over itself: the month's movements, and what is left to point.
enum CurrentMonthDestination: Hashable {
    case movements
    case toPoint
}

/// « Mon compte », pushed from the avatar on whichever tab shows it.
enum AccountDestination: Hashable { case account }

enum SavingsGoalDestination: Hashable {
    case list
    case detail(SavingsGoal)
    case history(SavingsGoal)
}

enum TemplateDestination: Hashable { case details(templateId: String) }

/// An element of « Mon patrimoine » pushed over the list (PUL-379).
enum NetWorthDestination: Hashable { case asset(id: String) }

// MARK: - Per-Section Navigation Stacks

extension AppState {
    /// Pushes onto the stack of the section currently on screen. A tab preserves its own
    /// navigation state, so a screen reached from the accueil belongs to the accueil's
    /// stack: appending to another tab's path builds a history its back button unwinds
    /// into a place the user never came from.
    func pushOnActiveStack(_ value: some Hashable) {
        switch selectedTab {
        case .currentMonth: currentMonthPath.append(value)
        case .budgets: budgetPath.append(value)
        case .savingsGoals: savingsGoalsPath.append(value)
        case .netWorth: netWorthPath.append(value)
        case .templates: templatePath.append(value)
        }
    }

    /// Unwinds the on-screen section back to its root, for the same reason.
    func popActiveStackToRoot() {
        switch selectedTab {
        case .currentMonth: currentMonthPath = NavigationPath()
        case .budgets: budgetPath = NavigationPath()
        case .savingsGoals: savingsGoalsPath = NavigationPath()
        case .netWorth: netWorthPath = NavigationPath()
        case .templates: templatePath = NavigationPath()
        }
    }

    /// The open iPhone Duo shows a month beside the list, the closed one pushes it: the two
    /// stacks hold different screens, so changing width rebuilds the stack. Folding passes the
    /// month that was beside the list, which the stack then opens on.
    func resetBudgetStack(showing budgetId: String? = nil) {
        budgetPath = NavigationPath()
        if let budgetId { budgetPath.append(BudgetDestination.details(budgetId: budgetId)) }
    }

    /// Opens a month from outside the budgets list (the widget). The page is pushed on the
    /// next turn, once the stack has taken the reset.
    func openBudgetMonth(_ budgetId: String) {
        resetBudgetStack()
        budgetSelection = budgetId
        Task { @MainActor in
            if !showsBudgetMonthBesideList {
                budgetPath.append(BudgetDestination.details(budgetId: budgetId))
            }
            selectedTab = .budgets
        }
    }
}
