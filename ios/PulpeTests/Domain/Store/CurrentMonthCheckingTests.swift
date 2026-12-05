import Foundation
@testable import Pulpe
import Testing

@MainActor
struct CurrentMonthCheckingTests {
    @Test func historyReordersForecastsAndResetClearsIt() throws {
        let store = CurrentMonthStore()
        let lines = [
            TestDataFactory.createBudgetLine(id: "salary", kind: .income),
            TestDataFactory.createBudgetLine(id: "rent", kind: .expense)
        ]
        store.populateForTesting(
            budget: TestDataFactory.createBudget(), budgetLines: lines,
            transactions: [TestDataFactory.createTransaction(id: "real")],
            checkingDays: ["rent": 1, "salary": 31]
        )
        #expect(store.uncheckedItems.map(\.id) == ["tx-real", "bl-rent", "bl-salary"])
        #expect(store.uncheckedCount == 3)
        // A check (and undo) arrives through the same shared snapshot as the budget page.
        let budget = try #require(store.budget)
        BudgetDetailCache.shared.store(
            budgetId: budget.id, budget: budget,
            budgetLines: [lines[0], lines[1].toggled()], transactions: []
        )
        #expect(store.adoptSharedSnapshotIfFresh())
        #expect(store.uncheckedItems.map(\.id) == ["bl-salary"])
        BudgetDetailCache.shared.store(budgetId: budget.id, budget: budget, budgetLines: lines, transactions: [])
        #expect(store.adoptSharedSnapshotIfFresh())
        #expect(store.uncheckedItems.map(\.id) == ["bl-rent", "bl-salary"])
        store.reset()
        store.populateForTesting(budgetLines: lines)
        #expect(store.uncheckedItems.map(\.id) == ["bl-salary", "bl-rent"])
    }

    // MARK: - Separated accounts (PUL-389)

    private static let chantier = ["chantier": "Chantier Dupont"]

    private static func separatedStore(
        lines: [BudgetLine], transactions: [Transaction],
        lineService: MockBudgetLineService = MockBudgetLineService(),
        transactionService: MockTransactionService = MockTransactionService()
    ) -> CurrentMonthStore {
        let store = CurrentMonthStore(budgetLineService: lineService, transactionService: transactionService)
        store.populateForTesting(
            budget: TestDataFactory.createBudget(), budgetLines: lines, transactions: transactions,
            separatedAccounts: chantier
        )
        return store
    }

    @Test("CA30: what is left to point on a separated account counts with the rest")
    func separatedMovementsCountToPoint() {
        let store = Self.separatedStore(
            lines: [
                TestDataFactory.createBudgetLine(id: "rent"),
                TestDataFactory.createBudgetLine(id: "carreleur", accountId: "chantier"),
                TestDataFactory.createBudgetLine(id: "menuisier", isChecked: true, accountId: "chantier")
            ],
            transactions: [TestDataFactory.createTransaction(id: "pose", accountId: "chantier")]
        )

        #expect(store.separatedUncheckedCount == 2)
        #expect(store.uncheckedCount == 3)
    }

    @Test("CA30: a month with only separated movements left to point is not « Tout est pointé »")
    func separatedAloneKeepsTheCount() {
        let store = Self.separatedStore(
            lines: [TestDataFactory.createBudgetLine(id: "carreleur", accountId: "chantier")], transactions: []
        )

        #expect(store.uncheckedItems.isEmpty)
        #expect(store.uncheckedCount == 1)
    }

    @Test("CA30: pointing a separated prévision keeps it in its account and leaves the budget totals alone")
    func pointingASeparatedLine() async throws {
        let line = TestDataFactory.createBudgetLine(id: "carreleur", amount: 3000, accountId: "chantier")
        let service = MockBudgetLineService()
        let store = Self.separatedStore(lines: [line], transactions: [], lineService: service)
        let before = store.metrics.remaining

        let pointed = await store.toggleBudgetLine(line)

        #expect(pointed)
        let section = try #require(store.separatedSections.first)
        #expect(section.budgetLines.map(\.isChecked) == [true])
        #expect(store.budgetLines.isEmpty)
        #expect(store.metrics.remaining == before)
        #expect(store.uncheckedCount == 0)
    }

    @Test("CA30: pointing a separated real keeps it in its account too")
    func pointingASeparatedTransaction() async throws {
        let real = TestDataFactory.createTransaction(id: "pose", accountId: "chantier")
        let store = Self.separatedStore(lines: [], transactions: [real])

        let pointed = await store.toggleTransaction(real)

        #expect(pointed)
        let section = try #require(store.separatedSections.first)
        #expect(section.transactions.map(\.isChecked) == [true])
        #expect(store.transactions.isEmpty)
    }

    @Test("a movement filed on an account loaded as separated leaves the budget, and comes back when it is put back")
    func registeringSeparatedAccounts() {
        let store = CurrentMonthStore()
        store.populateForTesting(
            budget: TestDataFactory.createBudget(),
            transactions: [TestDataFactory.createTransaction(id: "pose", accountId: "chantier")]
        )
        #expect(store.transactions.map(\.id) == ["pose"])

        store.registerSeparatedAccounts([TestDataFactory.makeAsset(id: "chantier", separatedFromBudget: true)])
        #expect(store.transactions.isEmpty)
        #expect(store.separatedSections.map(\.accountId) == ["chantier"])

        store.registerSeparatedAccounts([TestDataFactory.makeAsset(id: "chantier", separatedFromBudget: false)])
        #expect(store.transactions.map(\.id) == ["pose"])
        #expect(store.separatedSections.isEmpty)
    }
}
