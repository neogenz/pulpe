import Foundation
@testable import Pulpe
import Testing

/// PUL-398 CA5 to CA12: a row tapped in the comparison keeps its place with its real state, unchecks the
/// way it checks, and the screen leaves the list only on a button. The web twin is `reconcile-accounts-dialog.spec.ts`.
@MainActor
struct ReconcileTouchedRowsTests {
    private typealias Suggestion = ReconcileAccountsFlow.Suggestion

    private let assurance = TestDataFactory.createBudgetLine(id: "assurance", name: "Assurance", amount: 100)
    private let essence = TestDataFactory.createTransaction(id: "essence", name: "Essence", amount: 60)
    private let pharmacie = TestDataFactory.createTransaction(id: "pharmacie", name: "Pharmacie", amount: 40)
    private let checkedEssence = TestDataFactory.createTransaction(
        id: "essence", name: "Essence", amount: 60, isChecked: true
    )
    private let checkedPharmacie = TestDataFactory.createTransaction(
        id: "pharmacie", name: "Pharmacie", amount: 40, isChecked: true
    )
    private var essenceRow: Suggestion { Suggestion(.transaction(essence)) }

    private func makeFlow(accounts: String = "950") -> ReconcileAccountsFlow {
        let flow = ReconcileAccountsFlow(
            budgetId: "budget-current", entryName: "Écart avec mes comptes",
            createTransaction: { _ in throw CancellationError() }, onAdjustmentCreated: { _ in },
            onCompleted: { _ in }
        )
        flow.accounts[0].amountText = accounts
        flow.compare()
        return flow
    }

    private func read(
        _ flow: ReconcileAccountsFlow, realized: Decimal, transactions: [Transaction],
        items: [CurrentMonthStore.CheckableItem] = []
    ) -> ReconcileAccountsFlow.Comparison? {
        flow.comparison(
            realizedBalance: realized, lines: [], transactions: transactions,
            separatedSections: [], currency: .chf, budgetItems: items
        )
    }

    private func tap(
        _ flow: ReconcileAccountsFlow, _ row: Suggestion, checked: Bool, at place: Int,
        realized: Decimal, accepts: Bool = true
    ) async -> Bool {
        #expect(flow.beginCheck(at: place))
        return await flow.check(row, checked: checked, realizedBalance: realized) { accepts }
    }

    @Test("CA5: a checked row keeps the place it had at its first tap, shown checked")
    func checkedRow_keepsItsPlace() async throws {
        let flow = makeFlow(accounts: "900")
        let opened = try #require(flow.comparison(
            realizedBalance: 1050, lines: [assurance], transactions: [essence, pharmacie]
        ))
        #expect(opened.suggestions.map(\.id) == ["bl-assurance", "tx-essence", "tx-pharmacie"])

        #expect(await tap(flow, opened.suggestions[1], checked: true, at: 1, realized: 1050))
        let after = try #require(flow.comparison(
            realizedBalance: 990, lines: [assurance], transactions: [checkedEssence, pharmacie]
        ))

        #expect(after.suggestions[1].id == "tx-essence")
        #expect(after.suggestions[1].isChecked)
        #expect(after.suggestions.filter(\.isChecked).count == 1)
    }

    @Test("CA6: tapping a checked row again unchecks it, in place, and the gap comes back")
    func uncheck_restoresTheRowAndTheGap() async throws {
        let flow = makeFlow()
        #expect(await tap(flow, essenceRow, checked: true, at: 0, realized: 1050))
        #expect(await tap(flow, essenceRow, checked: false, at: 0, realized: 990))

        let back = try #require(flow.comparison(realizedBalance: 1050, lines: [], transactions: [essence, pharmacie]))

        #expect(back.gap == Decimal(-100))
        #expect(back.suggestions.first?.id == "tx-essence")
        #expect(back.suggestions.first?.isChecked == false)
        #expect(flow.touched.count == 1)
    }

    @Test("CA10: a refused uncheck leaves the row checked, in place, and shows no new screen")
    func refusedUncheck_keepsTheRowChecked() async throws {
        let flow = makeFlow()
        #expect(await tap(flow, essenceRow, checked: true, at: 0, realized: 1050))

        #expect(await tap(flow, essenceRow, checked: false, at: 0, realized: 990, accepts: false) == false)

        // The store rolled the row back: the page still reads it checked.
        let still = try #require(flow.comparison(
            realizedBalance: 990, lines: [], transactions: [checkedEssence, pharmacie]
        ))
        #expect(still.suggestions.first { $0.id == "tx-essence" }?.isChecked == true)
        #expect(flow.touched.count == 1)
        #expect(still.screen == .suggestions)
    }

    @Test("CA10: a refused first tap touches nothing: the buttons stay the first ones")
    func refusedFirstTap_isNotTouched() async throws {
        let flow = makeFlow()
        let opened = try #require(flow.comparison(realizedBalance: 1050, lines: [], transactions: [essence, pharmacie]))

        #expect(await tap(flow, opened.suggestions[0], checked: true, at: 0, realized: 1050, accepts: false) == false)

        #expect(!flow.hasTouched)
    }

    @Test("CA8: the screen stays on the list at a gap of 0 and with nothing left to check, until a button")
    func screen_staysOnTheList_untilAButton() async throws {
        let flow = makeFlow()
        #expect(await tap(flow, essenceRow, checked: true, at: 0, realized: 1050))
        #expect(await tap(flow, Suggestion(.transaction(pharmacie)), checked: true, at: 1, realized: 990))

        let zero = try #require(flow.comparison(
            realizedBalance: 950, lines: [], transactions: [checkedEssence, checkedPharmacie]
        ))
        #expect(zero.gap == 0)
        #expect(zero.screen == .suggestions)

        flow.dismissSuggestions()
        let left = flow.comparison(realizedBalance: 950, lines: [], transactions: [checkedEssence, checkedPharmacie])
        #expect(left?.screen == .matched)
    }

    @Test("CA9: « Continuer » leaves the list for the screen the gap calls for")
    func continueButton_leadsToTheComputedScreen() async throws {
        let flow = makeFlow(accounts: "800")
        let opened = try #require(flow.comparison(realizedBalance: 1050, lines: [], transactions: [pharmacie]))
        #expect(await tap(flow, opened.suggestions[0], checked: true, at: 0, realized: 1050))
        let onList = flow.comparison(realizedBalance: 1010, lines: [], transactions: [checkedPharmacie])
        #expect(onList?.screen == .suggestions)

        flow.dismissSuggestions()

        let left = flow.comparison(realizedBalance: 1010, lines: [], transactions: [checkedPharmacie])
        #expect(left?.screen == .largeGap)
        #expect(!flow.onList)
    }

    @Test("« Voir les autres » appends the other items under the suggestions, and the screen does not change")
    func showOthers_appendsInPlace_screenUnchanged() throws {
        let flow = makeFlow()
        let courses = TestDataFactory.createTransaction(id: "courses", name: "Courses", amount: 25)
        let items: [CurrentMonthStore.CheckableItem] = [.transaction(courses)]
        let before = try #require(read(flow, realized: 1050, transactions: [essence, pharmacie], items: items))
        #expect(before.others.map(\.id) == ["tx-courses"])
        #expect(!before.suggestions.map(\.id).contains("tx-courses"))

        flow.showOthers()
        let after = try #require(read(flow, realized: 1050, transactions: [essence, pharmacie], items: items))

        #expect(after.suggestions.map(\.id) == before.suggestions.map(\.id) + ["tx-courses"])
        #expect(after.others.isEmpty)
        #expect(after.screen == before.screen)
        #expect(after.gap == before.gap)
    }

    @Test("a saving among the others keeps « Aucune dépense ne correspond », as on the web")
    func showOthers_savingAmongThem_keepsTheExpenseButton() throws {
        let flow = makeFlow()
        let vacances = TestDataFactory.createTransaction(id: "vacances", name: "Vacances", amount: 25, kind: .saving)
        let items: [CurrentMonthStore.CheckableItem] = [.transaction(vacances)]
        flow.showOthers()
        let shown = try #require(read(flow, realized: 1050, transactions: [essence, pharmacie], items: items))
        #expect(shown.suggestions.map(\.id).contains("tx-vacances"))

        let wording = ReconcileCompareStepView.suggestionsWording(shown, hasOwedRow: false)
        #expect(wording.dismiss == AppLocale.string("Aucune dépense ne correspond"))
    }

    @Test("a row tapped among the others keeps its place, and a new comparison hides them again")
    func tappedOther_followsTheTouchedRule() async throws {
        let flow = makeFlow()
        let courses = TestDataFactory.createTransaction(id: "courses", name: "Courses", amount: 25)
        let items: [CurrentMonthStore.CheckableItem] = [.transaction(courses)]
        flow.showOthers()
        let opened = try #require(read(flow, realized: 1050, transactions: [essence, pharmacie], items: items))
        let place = try #require(opened.suggestions.firstIndex { $0.id == "tx-courses" })
        #expect(await tap(flow, opened.suggestions[place], checked: true, at: place, realized: 1050))
        let checkedCourses = TestDataFactory.createTransaction(
            id: "courses", name: "Courses", amount: 25, isChecked: true
        )

        let after = try #require(read(flow, realized: 1025, transactions: [essence, pharmacie, checkedCourses]))
        #expect(after.suggestions.firstIndex { $0.id == "tx-courses" } == place)
        #expect(after.suggestions[place].isChecked)

        flow.editAccounts()
        flow.compare()
        #expect(!flow.isShowingOthers)
    }

    @Test("new balances and the way back to step 1 leave the list and forget the touched rows")
    func compareAndEdit_leaveTheList() async throws {
        let flow = makeFlow()
        let opened = try #require(flow.comparison(realizedBalance: 1050, lines: [], transactions: [essence, pharmacie]))
        #expect(await tap(flow, opened.suggestions[0], checked: true, at: 0, realized: 1050))
        #expect(flow.onList)

        flow.editAccounts()
        #expect(!flow.onList)
        flow.compare()
        #expect(!flow.hasTouched)
    }

    @Test("CA12: a row of an earlier month keeps the state of its last successful write")
    func earlierMonthRow_followsItsLastWrite() async throws {
        let flow = makeFlow()
        var row = Suggestion(.transaction(essence))
        row.earlierMonth = .init(month: 10, year: 2026)
        #expect(await tap(flow, row, checked: true, at: 0, realized: 1050))

        func shown() -> Bool? {
            flow.touchedSuggestions(lines: [], transactions: [], sections: []).first?.isChecked
        }
        #expect(shown() == true)
        #expect(await tap(flow, row, checked: false, at: 0, realized: 1050, accepts: false) == false)
        #expect(shown() == true)
        #expect(await tap(flow, row, checked: false, at: 0, realized: 1050))
        #expect(shown() == false)
    }

    @Test("the toggle receives the item as the page holds it now, so an uncheck unchecks")
    func checking_handsOverTheLiveItem() async {
        nonisolated(unsafe) var received: Bool?
        let checking = ReconciliationChecking(
            items: [], transactions: [checkedEssence], budgetLines: [],
            syncingTransactionIds: [], syncingBudgetLineIds: [],
            toggle: { item in
                if case .transaction(let transaction, _) = item { received = transaction.isChecked }
                return true
            }
        )

        _ = await checking.check(.transaction(essence))

        #expect(received == true)
    }
}
