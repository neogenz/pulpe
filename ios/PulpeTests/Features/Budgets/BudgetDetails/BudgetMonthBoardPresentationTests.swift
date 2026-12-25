import Foundation
@testable import Pulpe
import Testing

/// What the month screen writes, per the V2 boards: the hero figure split for its two sizes,
/// the note beside it, the chip counts and the subtitle of an unplanned movement.
@Suite
struct BudgetMonthBoardPresentationTests {
    private let calendar = Calendar.current

    private func date(_ year: Int, _ month: Int, _ day: Int) throws -> Date {
        try #require(calendar.date(from: DateComponents(year: year, month: month, day: day, hour: 12)))
    }

    @Test("the hero figure keeps its cents apart, and only when there are some")
    func heroParts_splitTheCents() {
        let withCents = HeroAmount.parts(of: Decimal(string: "1234.50") ?? 0, currency: .chf)
        #expect(withCents.cents == ".50")
        #expect(withCents.units + ".50" == (Decimal(string: "1234.50") ?? 0).asAmount(for: .chf))
        #expect(withCents.sign.isEmpty)

        let round = HeroAmount.parts(of: 50, currency: .chf)
        #expect(round.cents == nil)
        #expect(round.units == Decimal(50).asAmount(for: .chf))
    }

    @Test("a month short of money shows a true minus before the figure")
    func heroParts_negativeTakesATrueMinus() {
        let parts = HeroAmount.parts(of: Decimal(string: "-12.30") ?? 0, currency: .eur)
        #expect(parts.sign == "\u{2212}")
        #expect(parts.cents == ",30")
    }

    @Test("the note says how long the month still runs, or when it starts, and nothing from its last day on")
    func heroNote_followsThePeriod() throws {
        #expect(BudgetDetailsView.heroNote(month: 12, year: 2026, payDayOfMonth: nil, now: try date(2026, 12, 10))
            == "pour 21 jours")
        #expect(BudgetDetailsView.heroNote(month: 12, year: 2026, payDayOfMonth: nil, now: try date(2026, 12, 30))
            == "pour 1 jour")
        #expect(BudgetDetailsView.heroNote(month: 12, year: 2026, payDayOfMonth: nil, now: try date(2026, 12, 31))
            == nil)
        #expect(BudgetDetailsView.heroNote(month: 12, year: 2026, payDayOfMonth: nil, now: try date(2026, 11, 9))
            == "dans 22 jours")
        #expect(BudgetDetailsView.heroNote(month: 12, year: 2026, payDayOfMonth: nil, now: try date(2027, 1, 5))
            == nil)
    }

    @Test("« Tout » shows no count, « Dépassées » only when some are")
    func chipCounts_matchTheBoard() {
        let quiet = CheckedFilterCounts(unchecked: 3, all: 7, over: 0)
        #expect(BudgetTypeFilter.shownCount(for: .all, in: quiet) == nil)
        #expect(BudgetTypeFilter.shownCount(for: .over, in: quiet) == nil)
        #expect(BudgetTypeFilter.shownCount(for: .unchecked, in: quiet) == 3)

        let over = CheckedFilterCounts(unchecked: 3, all: 7, over: 2)
        #expect(BudgetTypeFilter.shownCount(for: .over, in: over) == 2)
    }

    @Test("an unplanned movement says so, then its day, and never that it is pointed")
    func unplannedSubtitle_namesTheDay() throws {
        #expect(BudgetDetailsFreeTransactionRow.subtitle(for: .now, kind: .expense) == "Imprévu · aujourd'hui")
        let day = try date(2026, 12, 5)
        let label = Formatters.dayMonthLabel(for: day)
        #expect(BudgetDetailsFreeTransactionRow.subtitle(for: day, kind: .income) == "Imprévu · \(label)")
        #expect(BudgetDetailsFreeTransactionRow.subtitle(for: day, kind: .saving) == label)
    }
}
