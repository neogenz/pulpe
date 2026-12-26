@testable import Pulpe
import Testing

@Suite("MovementSheetContext")
@MainActor
struct MovementSheetContextTests {
    private func makeStore() -> CurrentMonthStore {
        let store = CurrentMonthStore()
        store.populateForTesting(
            budget: TestDataFactory.createBudget(id: "november", rollover: 80),
            budgetLines: [
                TestDataFactory.createBudgetLine(id: "food"),
                TestDataFactory.createBudgetLine(id: "tiles", accountId: "chantier"),
            ],
            transactions: [TestDataFactory.createTransaction(id: "shop")],
            separatedAccounts: ["chantier": "Chantier"]
        )
        return store
    }

    @Test func theSheetReadsTheMonthLoaded_separatedAccountsBeside() {
        let context = MovementSheetContext(store: makeStore(), budgetId: "november", source: .addButton)

        #expect(context.budgetLines.map(\.id) == ["food"])
        #expect(context.allLines.map(\.id) == ["food", "tiles"])
        #expect(context.allTransactions.map(\.id) == ["shop"])
        #expect(context.ledger.rollover == 80)
    }

    @Test func anotherMonthThanTheOneLoaded_opensEmpty() {
        let context = MovementSheetContext(store: makeStore(), budgetId: "december", source: .addButton)

        #expect(context.allLines.isEmpty)
        #expect(context.allTransactions.isEmpty)
        #expect(context.rollover == 0)
    }
}
