import Foundation
@testable import Pulpe
import Testing

struct MonthMovementsTests {
    private static func chantier(separated: Bool) -> Asset {
        TestDataFactory.makeAsset(id: "chantier", name: "Chantier Dupont", separatedFromBudget: separated)
    }

    @Test("an account put back in the budget is dropped: a reload files its movement on the budget side")
    func accountPutBackInTheBudget_isNoLongerSeparated() {
        let knownSeparated = MonthMovements().knowing([Self.chantier(separated: true)])
        #expect(knownSeparated.separatedIds == ["chantier"])

        let putBack = knownSeparated.knowing([Self.chantier(separated: false)])
        let menuisier = TestDataFactory.createTransaction(
            id: "menuisier", name: "Menuisier", amount: 5000, accountId: "chantier"
        )
        let reloaded = MonthMovements(
            budgetLines: [], transactions: [menuisier], separated: [], knownAccounts: putBack.accountNames
        )

        #expect(reloaded.sections.isEmpty)
        #expect(reloaded.budgetSide.transactions.map(\.id) == ["menuisier"])
    }

    @Test("an announced savings withdrawal is realized by its income, so it is never left to point")
    @MainActor
    func plannedWithdrawal_isNeverToPoint() {
        func withdrawal(_ id: String, accountId: String? = nil) -> BudgetLine {
            var line = TestDataFactory.createBudgetLine(id: id, amount: 500, kind: .income, accountId: accountId)
            line.sourceSavingsGoalId = "voyage"
            return line
        }
        let loyer = TestDataFactory.createBudgetLine(id: "loyer", amount: 1500)
        let materiaux = TestDataFactory.createBudgetLine(id: "materiaux", amount: 100, accountId: "chantier")
        let lines = [loyer, withdrawal("retrait"), materiaux, withdrawal("retrait-chantier", accountId: "chantier")]

        let month = MonthMovements(storedLines: lines, accountNames: ["chantier": "Chantier Dupont"])

        #expect(month.uncheckedCount == 2)
        #expect(month.separatedUncheckedCount == 1)
        let toPoint = CurrentMonthStore.uncheckedItems(budgetLines: month.budgetSide.budgetLines, transactions: [])
        #expect(toPoint.map(\.id) == [CurrentMonthStore.CheckableItem.budgetLine(loyer).id])
        #expect(ToPointPage.lines(in: lines, pointedHere: ["retrait"]).map(\.id) == ["loyer", "materiaux"])
    }

    @Test("an account the server files on the budget side is dropped, even when this device knew it as separated")
    func accountPutBackElsewhere_isDroppedByTheServerResponse() {
        let loyer = TestDataFactory.createTransaction(id: "loyer", name: "Loyer", amount: 2400, accountId: "chantier")

        let reloaded = MonthMovements(
            budgetLines: [], transactions: [loyer], separated: [], knownAccounts: ["chantier": "Chantier Dupont"]
        )

        #expect(reloaded.separatedIds.isEmpty)
        #expect(reloaded.budgetSide.transactions.map(\.id) == ["loyer"])
    }
}
