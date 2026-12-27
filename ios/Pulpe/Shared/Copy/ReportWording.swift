import Foundation

/// How a month's name reads inside a title: « Report d'octobre », « Bilan de mars ».
enum ReportWording {
    /// "Report d'octobre" / "Report de septembre": French elides before a vowel; the other
    /// languages translate both keys the same.
    /// `nil` when the month the report comes from is not known: « Report du mois précédent ».
    static func reportTitle(of month: Int?) -> String {
        guard let month else { return AppLocale.string("Report du mois précédent") }
        let name = Formatters.monthNameInText(for: month)
        return elides(name) ? AppLocale.string("Report d'\(name)") : AppLocale.string("Report de \(name)")
    }

    /// Whether French writes « d' » rather than « de » before this word. No « h » nor « y »: a goal
    /// can be called « Hollande » or « Yoga », and no month starts with either.
    static func elides(_ word: String) -> Bool {
        guard let first = word.lowercased().first else { return false }
        return "aeiouàâäéèêëîïôöûüœ".contains(first)
    }
}

extension ReportWording {
    /// « Plus le report d'octobre 2027, connu à la fin du mois. » under a new month's figure (V2 `Nouveau mois`).
    static func newMonthCarryOverNote(month: Int, year: Int) -> String {
        let previous = BudgetPeriodCalculator.addMonths(BudgetPeriod(month: month, year: year), -1)
        let name = "\(Formatters.monthNameInText(for: previous.month)) \(String(previous.year))"
        return elides(name)
            ? AppLocale.string(
                "Plus le report d'\(name), connu à la fin du mois. Ton disponible actuel ne change pas."
            )
            : AppLocale.string(
                "Plus le report de \(name), connu à la fin du mois. Ton disponible actuel ne change pas."
            )
    }

    /// « Créer le budget de mars » / « Créer le budget d'août ».
    static func createBudgetTitle(of monthName: String) -> String {
        elides(monthName)
            ? AppLocale.string("Créer le budget d'\(monthName)")
            : AppLocale.string("Créer le budget de \(monthName)")
    }

    static func missingBudgetNote(of monthName: String) -> String {
        elides(monthName)
            ? AppLocale.string("Crée d'abord le budget d'\(monthName)")
            : AppLocale.string("Crée d'abord le budget de \(monthName)")
    }

    static func spreadRemainderNote(of monthName: String) -> String {
        elides(monthName)
            ? AppLocale.string("Le mois d'\(monthName) porte quelques centimes de plus.")
            : AppLocale.string("Le mois de \(monthName) porte quelques centimes de plus.")
    }

    static func availableIfRemovedTitle(of month: Int) -> String {
        let name = Formatters.monthNameInText(for: month)
        return elides(name)
            ? AppLocale.string("Si tu retires : ton disponible d'\(name)")
            : AppLocale.string("Si tu retires : ton disponible de \(name)")
    }

    /// « Retiré de Voyage au Japon : il y reste 2'950. », without the figure while it is unknown.
    static func goalWithdrawalNote(goal: String, left: String?) -> String {
        guard let left else {
            return elides(goal)
                ? AppLocale.string("Retiré d'\(goal).")
                : AppLocale.string("Retiré de \(goal).")
        }
        return elides(goal)
            ? AppLocale.string("Retiré d'\(goal) : il y reste \(left).")
            : AppLocale.string("Retiré de \(goal) : il y reste \(left).")
    }

    /// « Ton disponible de novembre » / « Ton disponible d'avril »: the impact block's title.
    static func availableTitle(of month: Int) -> String {
        let name = Formatters.monthNameInText(for: month)
        return elides(name)
            ? AppLocale.string("Ton disponible d'\(name)")
            : AppLocale.string("Ton disponible de \(name)")
    }
}

extension ReportWording {
    /// The month a report comes from: the last budget before `month`/`year` among `budgets`.
    /// The server carries over from that budget, which is not the calendar month before when
    /// the user skipped one. `nil` when the list does not hold it.
    static func sourceMonth(before month: Int, year: Int, among budgets: [BudgetSparse]) -> Int? {
        budgets
            .compactMap { budget -> (year: Int, month: Int)? in
                guard let budgetMonth = budget.month, let budgetYear = budget.year,
                      (budgetYear, budgetMonth) < (year, month) else { return nil }
                return (budgetYear, budgetMonth)
            }
            .max { $0 < $1 }?
            .month
    }
}
