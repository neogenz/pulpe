import Foundation

/// The sentences that announce a change of side before it is saved or an account is deleted.
enum AssetBudgetImpactWording {
    /// « 3 mouvements d'octobre à novembre quittent ton budget. Ton disponible de novembre passe de
    /// 11’000 à 6’000. » then, for the default account, the line saying it is no longer.
    static func message(
        _ impact: AssetBudgetImpact,
        leaving: Bool,
        currency: SupportedCurrency,
        defaultAccountName: String? = nil
    ) -> String {
        var paragraphs = [movements(impact, leaving: leaving), available(impact, currency: currency)]
        if let defaultAccountName {
            paragraphs.append(AppLocale.string("\(defaultAccountName) ne sera plus ton compte par défaut") + ".")
        }
        return paragraphs.compactMap { $0 }.joined(separator: "\n")
    }

    /// A deleted account's movements return to the budget, and its history goes with it.
    static func deletionMessage(_ impact: AssetBudgetImpact, currency: SupportedCurrency) -> String {
        let history = AppLocale.string("Tout son historique de valeurs est supprimé aussi.")
        return message(impact, leaving: false, currency: currency) + "\n" + history
    }

    /// An archived account is already out of the totals: « Archiver plutôt » means nothing for it.
    static func offersArchiving(_ asset: Asset) -> Bool { asset.archivedAt == nil }

    private static func movements(_ impact: AssetBudgetImpact, leaving: Bool) -> String {
        let count = impact.movementCount
        guard let first = impact.firstMonth, let last = impact.lastMonth, impact.available != nil else {
            return leaving
                ? AppLocale.string("\(count) mouvements quittent ton budget.")
                : AppLocale.string("\(count) mouvements reviennent dans ton budget.")
        }
        let span = span(from: first, to: last, currentYear: impact.currentMonth.year)
        return leaving
            ? AppLocale.string("\(count) mouvements \(span) quittent ton budget.")
            : AppLocale.string("\(count) mouvements \(span) reviennent dans ton budget.")
    }

    private static func span(from first: BudgetPeriod, to last: BudgetPeriod, currentYear: Int) -> String {
        let start = name(of: first, currentYear: currentYear)
        guard first != last else {
            return ReportWording.elides(start) ? AppLocale.string("d'\(start)") : AppLocale.string("de \(start)")
        }
        let end = name(of: last, currentYear: currentYear)
        return ReportWording.elides(start)
            ? AppLocale.string("d'\(start) à \(end)")
            : AppLocale.string("de \(start) à \(end)")
    }

    private static func name(of period: BudgetPeriod, currentYear: Int) -> String {
        let month = Formatters.monthNameInText(for: period.month)
        return period.year == currentYear ? month : "\(month) \(period.year)"
    }

    private static func available(_ impact: AssetBudgetImpact, currency: SupportedCurrency) -> String? {
        guard let available = impact.available else { return nil }
        let title = ReportWording.availableTitle(of: impact.currentMonth.month)
        guard available.before != available.after else { return AppLocale.string("\(title) ne change pas.") }
        let before = available.before.asAdaptiveAmount(for: currency)
        let after = available.after.asAdaptiveAmount(for: currency)
        return AppLocale.string("\(title) passe de \(before) à \(after).")
    }
}
