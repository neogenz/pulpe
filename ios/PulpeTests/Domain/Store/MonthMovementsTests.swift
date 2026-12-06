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
