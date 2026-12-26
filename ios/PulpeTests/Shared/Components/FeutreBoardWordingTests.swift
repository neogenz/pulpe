import Foundation
@testable import Pulpe
import Testing

/// The words and orders the V2 « Budgets » and « Accueil » boards fix for the movement lists,
/// « À pointer », « Enveloppe » and the movement and prévision sheets.
struct FeutreBoardWordingTests {
    private let planned = TestDataFactory.createTransaction(id: "a", budgetLineId: "line-1", isChecked: true)
    private let free = TestDataFactory.createTransaction(id: "b")
    private let freeSaving = TestDataFactory.createTransaction(id: "c", kind: .saving)

    @Test("The nature toggle starts with Dépense")
    func kindToggleStartsWithExpense() {
        #expect(KindToggle.order == [.expense, .income, .saving])
    }

    @Test("A movement row names its prévision only: the circle says it is pointed")
    func movementRowSubtitleDropsPointed() {
        #expect(MovementRowPresentation.subtitle(for: planned, lineName: "Courses") == "Courses")
        #expect(MovementRowPresentation.subtitle(for: free, lineName: nil) == "Imprévu")
        #expect(MovementRowPresentation.subtitle(for: freeSaving, lineName: nil) == "Épargne")
    }

    @Test("Only a movement outside any prévision wears the « Imprévu » tag")
    func unplannedTag() {
        #expect(MovementRowPresentation.isUnplannedTag(free, lineName: nil))
        #expect(!MovementRowPresentation.isUnplannedTag(freeSaving, lineName: nil))
        #expect(!MovementRowPresentation.isUnplannedTag(planned, lineName: "Courses"))
    }

    @Test("The filter and the calculation gather them as « Imprévus »")
    func unplannedPlural() {
        #expect(PendingWording.unplannedPlural == "Imprévus")
    }

    @Test("A short date keeps the French first of the month")
    func abbreviatedDayMonth() throws {
        let calendar = Calendar(identifier: .gregorian)
        let third = try #require(calendar.date(from: DateComponents(year: 2025, month: 11, day: 3)))
        let first = try #require(calendar.date(from: DateComponents(year: 2025, month: 11, day: 1)))
        #expect(Formatters.dayMonthLabel(for: third, in: .fr, abbreviated: true) == "3 nov.")
        #expect(Formatters.dayMonthLabel(for: first, in: .fr, abbreviated: true) == "1er nov.")
    }

    @Test("A period that starts on the 1st keeps the French first of the month")
    func periodRangeFromTheFirst() {
        #expect(Formatters.periodRange(month: 11, year: 2025, payDayOfMonth: nil) == "1er nov. au 30 nov.")
        #expect(Formatters.periodRange(month: 11, year: 2025, payDayOfMonth: 25) == "25 oct. au 24 nov.")
    }

    @Test("A past day of the Mouvements list reads « Samedi 1er nov. »")
    func dayGroupLabel() throws {
        let calendar = Calendar(identifier: .gregorian)
        let saturday = try #require(calendar.date(from: DateComponents(year: 2025, month: 11, day: 1)))
        #expect(MovementDayGroup(id: saturday, transactions: []).fullLabel == "Samedi 1er nov.")
    }

    @Test("« À pointer » says « Courses à l’instant », else the place and a short date")
    func toPointMovementFact() {
        #expect(ToPointPresentation.movementFact(for: planned, lineName: "Courses", pointedNow: true)
            == "Courses à l’instant")
        let shortDate = Formatters.dayMonthLabel(for: free.transactionDate, abbreviated: true)
        #expect(ToPointPresentation.movementFact(for: free, lineName: nil, pointedNow: false)
            == "Imprévu · \(shortDate)")
    }

    @Test("A prévision's impact names the month, not a verdict")
    func forecastImpactTitle() {
        let impact = MovementImpact(
            before: 1_000, after: 920, lineBefore: nil, lineAfter: nil, accounts: [], onceChecked: false
        )
        #expect(impact.forecastTitle(month: 11, currency: .chf) == "Ton disponible de novembre")
        #expect(impact.forecastTitle(month: nil, currency: .chf) == impact.title(currency: .chf))
    }

    @Test("A revenu's chip shows what was planned, an expense's what is left")
    func lineChipCaption() {
        let salary = TestDataFactory.createBudgetLine(name: "Salaire", amount: 6200, kind: .income)
        let transport = TestDataFactory.createBudgetLine(name: "Transport", amount: 120, kind: .expense)
        #expect(MovementSheet.chipCaption(for: salary, left: 2700, currency: .chf) == "6’200 prévus")
        #expect(MovementSheet.chipCaption(for: transport, left: 88, currency: .chf) == "reste 88")
    }

    @Test("A spread prévision says its monthly share is set aside, a single one says nothing")
    func spreadReservedNote() {
        #expect(AddBudgetLineSheet.spreadReservedNote(share: 140, isSpread: true, currency: .chf)
            == "Ces 140 sont réservés : tu ne les dépenses pas ailleurs.")
        #expect(AddBudgetLineSheet.spreadReservedNote(share: 140, isSpread: false, currency: .chf) == nil)
    }

    @Test("« au total » stays under the figure once it is typed (V2 « Nouvelle prévision »)")
    func amountCaptionStaysUnderTypedFigure() throws {
        let root = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent()
        let source = try String(
            contentsOf: root.appendingPathComponent("Pulpe/Features/Budgets/BudgetDetails/AddBudgetLineSheet.swift"),
            encoding: .utf8
        )
        #expect(source.contains("caption: amountCaption"))
    }

    @Test("A one-off prévision reports « Les 80 de Cadeau anniversaire quittent novembre et sont prévus en décembre »")
    func postponeMessage() {
        let cadeau = TestDataFactory.createBudgetLine(name: "Cadeau anniversaire", amount: 80, recurrence: .oneOff)
        #expect(PostponeConfirmation.message(line: cadeau, month: 11, nextMonth: "décembre", currency: .chf)
            == "Les 80 de Cadeau anniversaire quittent novembre et sont prévus en décembre.")
    }

    @Test("Editing a one-off prévision also changes its nature, a monthly one names amount, name, tags")
    func editSubtitle() {
        let monthly = TestDataFactory.createBudgetLine(recurrence: .fixed)
        let once = TestDataFactory.createBudgetLine(recurrence: .oneOff)
        #expect(BudgetLineDetailPage.editSubtitle(for: monthly) == "Montant, nom, tags")
        #expect(BudgetLineDetailPage.editSubtitle(for: once) == "Montant, nom, nature, tags")
    }

    @Test("A prévision nothing went through yet reads « prévus · rien de dépensé »")
    func untouchedCaption() {
        #expect(BudgetLineHero.untouchedCaption(kind: .expense) == "prévus · rien de dépensé")
    }

    @Test("The spread's De/À rows read the month as in a sentence: « décembre 2026 »")
    func spreadMonthLongName() {
        #expect(SpreadMonth(year: 2026, month: 12).longName == "décembre 2026")
    }

    @Test("A new month's figure names the report it waits for: « Plus le report d'octobre 2027 »")
    func newMonthCarryOverNote() {
        #expect(ReportWording.newMonthCarryOverNote(month: 11, year: 2027)
            == "Plus le report d'octobre 2027, connu à la fin du mois. Ton disponible actuel ne change pas.")
        #expect(ReportWording.newMonthCarryOverNote(month: 1, year: 2028)
            == "Plus le report de décembre 2027, connu à la fin du mois. Ton disponible actuel ne change pas.")
    }

    @Test("A new month's period ends on the year it ends in: December paid on the 10th runs into 2028")
    func newMonthPeriodYear() {
        let december = BudgetDetailsView.periodRangeWithYear(month: 12, year: 2027, payDayOfMonth: 10)
        #expect(december.hasSuffix(" 2028"))
        let november = BudgetDetailsView.periodRangeWithYear(month: 11, year: 2027, payDayOfMonth: 25)
        #expect(november.hasSuffix(" 2027"))
    }

    @Test("« En tout » of the comparison reads the figure alone, with a true minus: « −150.70 »")
    func reconcileTotalHasNoSymbol() {
        #expect(Decimal(string: "-150.70")?.asMinusSignedAmount(for: .chf) == "\u{2212}150.70")
        #expect(Decimal(string: "2760.80")?.asMinusSignedAmount(for: .chf) == "2\u{2019}760.80")
    }

    @Test("« de » elides before a month or a goal that starts with a vowel")
    func elisionBeforeMonthsAndGoals() {
        #expect(ReportWording.createBudgetTitle(of: "août") == "Créer le budget d'août")
        #expect(ReportWording.createBudgetTitle(of: "mars") == "Créer le budget de mars")
        #expect(ReportWording.missingBudgetNote(of: "avril") == "Crée d'abord le budget d'avril")
        #expect(ReportWording.missingBudgetNote(of: "mai") == "Crée d'abord le budget de mai")
        #expect(ReportWording.spreadRemainderNote(of: "août") == "Le mois d'août porte quelques centimes de plus.")
        #expect(ReportWording.spreadRemainderNote(of: "juin") == "Le mois de juin porte quelques centimes de plus.")
        #expect(ReportWording.availableIfRemovedTitle(of: 8) == "Si tu retires : ton disponible d'août")
        #expect(ReportWording.availableIfRemovedTitle(of: 1) == "Si tu retires : ton disponible de janvier")
        #expect(ReportWording.goalWithdrawalNote(goal: "Voyage au Japon", left: "2950")
            == "Retiré de Voyage au Japon : il y reste 2950.")
        #expect(ReportWording.goalWithdrawalNote(goal: "Appart", left: "10") == "Retiré d'Appart : il y reste 10.")
        #expect(ReportWording.goalWithdrawalNote(goal: "Voyage", left: nil) == "Retiré de Voyage.")
        #expect(ReportWording.goalWithdrawalNote(goal: "Yoga", left: nil) == "Retiré de Yoga.")
    }

    @Test("A deletion says what it did to the disponible, never the amount removed")
    @MainActor
    func deletionToastDetail() throws {
        func detail(_ before: String, _ after: String, several: Bool = false) throws -> String {
            MutationQueue.deletionToastDetail(
                name: "Courses", isLastOfSeveral: several,
                before: try #require(Decimal(string: before)), after: try #require(Decimal(string: after)),
                currency: .chf
            )
        }
        #expect(try detail("1248.50", "1248.50") == "Courses · disponible inchangé")
        #expect(try detail("1248.50", "1388.50") == "Courses · disponible 1\u{2019}388.50")
        #expect(try detail("100", "-40") == "Courses · disponible \u{2212}40")
        #expect(try detail("100", "100", several: true) == "Dernière : Courses · disponible inchangé")
        #expect(try detail("100", "140", several: true) == "Dernière : Courses · disponible 140")
    }

    @Test("The Enveloppe gauge is ink, ochre only once the prévision is exceeded")
    @MainActor
    func envelopeGauge() {
        #expect(BudgetLineHero.gaugeFill(isOverrun: false) == .textPrimary)
        #expect(BudgetLineHero.gaugeFill(isOverrun: true) == .financialOverBudget)
    }

    @Test("A typed balance reads grouped once its field is left; what cannot be read stays as typed")
    @MainActor
    func typedBalanceIsGrouped() {
        #expect(ReconcileAccountRow.groupedText("2911.50", currency: .chf) == "2\u{2019}911.50")
        #expect(ReconcileAccountRow.groupedText("", currency: .chf).isEmpty)
        #expect(ReconcileAccountRow.groupedText("12.345", currency: .chf) == "12.345")
    }
}
