import Foundation

/// The words of the « À faire » rows. Pure, so the counts and the way names are joined are
/// pinned by tests rather than read off a screenshot.
enum HomeTodoPresentation {
    /// "4 mouvements à pointer" when only movements wait; "17 à pointer" once prévisions are in
    /// the count too, since a prévision is not a mouvement.
    static func toPointTitle(count: Int, includesForecasts: Bool) -> String {
        includesForecasts
            ? AppLocale.string("\(count) à pointer")
            : AppLocale.string("\(count) mouvements à pointer")
    }

    /// "Salaire, Loyer et 11 autres prévisions": what is waiting to be pointed on a first month.
    static func startSubtitle(names: [String]) -> String {
        switch names.count {
        case 0: ""
        case 1: names[0]
        case 2: AppLocale.string("\(names[0]) et \(names[1])")
        default: AppLocale.string("\(names[0]), \(names[1]) et \(names.count - 2) autres prévisions")
        }
    }

    /// "2 prévisions dépassées": how many ran past their plan; their names go underneath.
    static func driftTitle(count: Int) -> String {
        AppLocale.string("\(count) prévisions dépassées")
    }

    /// "Courses, Sorties": every prévision past its plan, the furthest past first.
    static func driftNames(_ names: [String]) -> String {
        names.joined(separator: ", ")
    }

    /// What the closed month leaves: its carry-over when it has one, else its verdict.
    static func recapSubtitle(_ recap: MonthRecap, currency: SupportedCurrency) -> String {
        if recap.carriedOver.rounded(2) > 0 {
            let carried = recap.carriedOver.asAmount(for: currency)
            return AppLocale.string("\(carried) reportés sur \(Formatters.monthNameInText(for: recap.openedMonth))")
        }
        switch recap.outcome {
        case .saved:
            return AppLocale.string("Bien joué, tu as mis \(recap.endingBalance.asCurrency(currency)) de côté.")
        case .overspent:
            let over = (-recap.endingBalance).asCurrency(currency)
            return AppLocale.string("Ça arrive : \(over) de plus que prévu.")
        case .balanced:
            return AppLocale.string("Budget respecté.")
        }
    }
}

enum HomePresentation {
    /// "25 oct. au 24 nov.": the period of a month that has no budget yet, under its name in the bar.
    static func periodRange(month: Int, year: Int, payDayOfMonth: Int?) -> String {
        let dates = BudgetPeriodCalculator.periodDates(month: month, year: year, payDayOfMonth: payDayOfMonth)
        let formatter = Formatters.dateFormatter("dMMM")
        return AppLocale.string(
            "\(formatter.string(from: dates.startDate)) au \(formatter.string(from: dates.endDate))"
        )
    }
}
