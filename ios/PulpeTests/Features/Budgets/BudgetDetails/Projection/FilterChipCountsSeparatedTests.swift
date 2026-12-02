import Foundation
@testable import Pulpe
import Testing

@Suite(.serialized)
@MainActor
struct FilterChipCountsSeparatedTests {
    @Test("the chip counts the budget and the separated sides, like the filtered list")
    func chipCountsBothSides() {
        let stack = ProjectionTestStack.makeStores()
        let budgetLines = (1...3).map { TestDataFactory.createBudgetLine(id: "b\($0)", kind: .expense) }
        let separatedLines = (1...2).map {
            TestDataFactory.createBudgetLine(id: "s\($0)", kind: .expense, accountId: "chantier")
        }
        var details = BudgetDetails(budget: TestDataFactory.createBudget(), transactions: [], budgetLines: budgetLines)
        details.separatedAccounts = [SeparatedAccountMovements(
            accountId: "chantier", accountName: "Chantier Dupont", budgetLines: separatedLines, transactions: []
        )]
        stack.data.applyDetails(details, ifGenerationMatches: stack.data.mutationGeneration)

        let state = BudgetDetailsProjector.project(
            dataStore: stack.data, filtersStore: stack.filters, syncStore: stack.sync, searchText: ""
        )

        let listed = state.sections.flatMap(\.items).count + state.separated.flatMap(\.items).count
        #expect(listed == 5)
        #expect(state.kindCounts.all == 5)
        #expect(state.kindCounts.expense == 5)
    }

    @Test("the unchecked count includes a separated unchecked line")
    func uncheckedCountsBothSides() {
        let stack = ProjectionTestStack.makeStores()
        let budgetLine = TestDataFactory.createBudgetLine(id: "b1", kind: .expense)
        let separatedLine = TestDataFactory.createBudgetLine(id: "s1", kind: .expense, accountId: "chantier")
        var details = BudgetDetails(budget: TestDataFactory.createBudget(), transactions: [], budgetLines: [budgetLine])
        details.separatedAccounts = [SeparatedAccountMovements(
            accountId: "chantier", accountName: "Chantier Dupont", budgetLines: [separatedLine], transactions: []
        )]
        stack.data.applyDetails(details, ifGenerationMatches: stack.data.mutationGeneration)

        let state = BudgetDetailsProjector.project(
            dataStore: stack.data, filtersStore: stack.filters, syncStore: stack.sync, searchText: ""
        )

        #expect(state.checkedCounts.unchecked == 2)
    }
}
