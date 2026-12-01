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
}
