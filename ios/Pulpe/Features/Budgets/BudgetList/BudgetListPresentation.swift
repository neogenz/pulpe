import Foundation

/// The words and groupings of the yearly view and its two creation sheets, kept out of
/// the views so they can be tested.
enum BudgetListPresentation {
    /// The rows under the year grid: the month in progress and the ones ahead. Closed months
    /// live only in the grid.
    struct Sections: Equatable {
        var current: [BudgetSparse] = []
        var upcoming: [BudgetSparse] = []
    }

    static func sections(of budgets: [BudgetSparse], currentPeriod: BudgetPeriod) -> Sections {
        let currentIndex = BudgetPeriodCalculator.periodIndex(currentPeriod)
        var sections = Sections()
        for budget in budgets {
            guard let month = budget.month, let year = budget.year else { continue }
            let index = BudgetPeriodCalculator.periodIndex(BudgetPeriod(month: month, year: year))
            if index == currentIndex {
                sections.current.append(budget)
            } else if index > currentIndex {
                sections.upcoming.append(budget)
            }
        }
        sections.upcoming.sort { ($0.month ?? 0) < ($1.month ?? 0) }
        return sections
    }

    /// One cell of the year grid: the month, its budget when it has one, and where it sits
    /// against the month being lived.
    struct MonthCell: Identifiable, Equatable {
        enum Timing { case past, current, ahead }

        let month: Int
        let year: Int
        let budget: BudgetSparse?
        let timing: Timing

        var id: Int { month }
        /// A month gone by without a budget stays as it is: nothing to open, too late to create.
        var isInert: Bool { budget == nil && timing == .past }
    }

    /// The twelve months of a year, January first, whether they have a budget or not.
    static func monthCells(year: Int, budgets: [BudgetSparse], currentPeriod: BudgetPeriod) -> [MonthCell] {
        let currentIndex = BudgetPeriodCalculator.periodIndex(currentPeriod)
        return (1...12).map { month in
            let index = BudgetPeriodCalculator.periodIndex(BudgetPeriod(month: month, year: year))
            let timing: MonthCell.Timing = index == currentIndex ? .current : (index < currentIndex ? .past : .ahead)
            let budget = budgets.first { $0.month == month && $0.year == year }
            return MonthCell(month: month, year: year, budget: budget, timing: timing)
        }
    }

    /// The share of the month's money already planned out, as the budget page's hero
    /// measures it: expenses against income plus what came over from the month before.
    static func usage(of budget: BudgetSparse) -> Double {
        let available = (budget.totalIncome ?? 0) + (budget.rollover ?? 0)
        guard available > 0 else { return 0 }
        return Double(truncating: ((budget.totalExpenses ?? 0) / available) as NSDecimalNumber)
    }

    static func usageLabel(_ usage: Double) -> String {
        let percent = Int((max(usage, 0) * 100).rounded())
        return AppLocale.string("\(percent) % engagé")
    }

    /// « Par défaut · 11 lignes »: the default flag or the description, then the line count.
    static func templateSubtitle(_ template: BudgetTemplate, lineCount: Int?) -> String? {
        template.subtitle(lineCount: lineCount)
    }

    /// The month as the V2 boards set it, in a row value or a sentence alike: « novembre 2027 ».
    static func monthYear(_ period: BudgetPeriod) -> String {
        "\(Formatters.monthNameInText(for: period.month)) \(period.year)"
    }
}
