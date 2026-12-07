import Foundation
@testable import Pulpe
import Testing

@MainActor
@Suite("Postponing a prévision: the note on next month")
struct PostponeConfirmationTests {
    private let cadeau = TestDataFactory.createBudgetLine(name: "Cadeau anniversaire", amount: 80)

    @Test("A budget-side prévision arrives with the report")
    func budgetSideLineArrivesWithTheReport() throws {
        let note = try #require(PostponeConfirmation.note(
            line: cadeau, isBudgetSide: true, nextMonth: "décembre", nextMonthRemaining: 1200, currency: .chf
        ))

        #expect(note.contains("Décembre"))
        #expect(note.contains("80"))
        #expect(note.contains("report"))
    }

    @Test("A separated account's prévision gets no note: it never enters the report")
    func separatedLineGetsNoNote() {
        let note = PostponeConfirmation.note(
            line: cadeau, isBudgetSide: false, nextMonth: "décembre", nextMonthRemaining: 1200, currency: .chf
        )

        #expect(note == nil)
    }
}
