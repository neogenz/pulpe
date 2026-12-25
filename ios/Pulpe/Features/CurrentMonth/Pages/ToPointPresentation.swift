import Foundation

/// What each row of « À pointer » says under its name. Pure, so the overrun / remainder /
/// rhythm rules are tested rather than eyeballed.
enum ToPointPresentation {
    struct LineFact: Equatable {
        let text: String
        let isOverrun: Bool
        var hasAmount = false
    }

    /// A prévision's one fact: how far past its plan it ran, what is left of it once movements
    /// were counted in it, else its rhythm (a saving says so first).
    static func lineFact(
        for line: BudgetLine,
        consumption: BudgetFormulas.Consumption,
        currency: SupportedCurrency
    ) -> LineFact {
        if consumption.available < 0 {
            let over = (-consumption.available).asAmount(for: currency)
            return LineFact(text: AppLocale.string("\(over) au-delà du prévu"), isOverrun: true, hasAmount: true)
        }
        if consumption.allocated > 0 {
            let left = consumption.available.asAmount(for: currency)
            return LineFact(text: AppLocale.string("Reste \(left)"), isOverrun: false, hasAmount: true)
        }
        let rhythm = line.spreadGroupId != nil ? PendingWording.spread : line.recurrence.label
        // First letter only: German keeps its noun capitals (« jeden Monat »).
        let inSentence = rhythm.prefix(1).lowercased() + rhythm.dropFirst()
        let text = line.kind == .saving ? AppLocale.string("Épargne · \(inSentence)") : rhythm
        return LineFact(text: text, isOverrun: false)
    }

    /// Just pointed from this page and still pointed: an un-point or an undo ends the « à l'instant ».
    static func isPointedNow(pointedHere: Set<String>, id: String, isChecked: Bool) -> Bool {
        pointedHere.contains(id) && isChecked
    }

    /// "Courses à l’instant", "Imprévu · aujourd'hui", "Épargne · 5 déc.": where the movement
    /// was counted, then that it was just pointed, or when it was noted.
    static func movementFact(
        for transaction: Transaction,
        lineName: String?,
        pointedNow: Bool,
        calendar: Calendar = .current
    ) -> String {
        let place = MovementRowPresentation.subtitle(for: transaction, lineName: lineName) ?? PendingWording.unplanned
        if pointedNow { return AppLocale.string("\(place) à l’instant") }
        let date = transaction.transactionDate
        let when = if calendar.isDateInToday(date) {
            AppLocale.string("aujourd'hui")
        } else if calendar.isDateInYesterday(date) {
            AppLocale.string("hier")
        } else {
            Formatters.dayMonthLabel(for: date, abbreviated: true)
        }
        return "\(place) · \(when)"
    }
}
