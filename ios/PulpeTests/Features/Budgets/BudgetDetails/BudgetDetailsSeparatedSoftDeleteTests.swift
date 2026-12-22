import Foundation
@testable import Pulpe
import Testing

/// A separated prévision deleted inside the undo window (PUL-389): the disponible stays put and a
/// reload keeps the separated sections.
@Suite(.serialized)
@MainActor
struct BudgetDetailsSeparatedSoftDeleteTests {
    private static let income = TestDataFactory.createBudgetLine(id: "salary", amount: 6000, kind: .income)
    private static let tiler = TestDataFactory.createBudgetLine(id: "tiler", amount: 3000, accountId: "chantier")
    private static let real = TestDataFactory.createTransaction(id: "real", budgetLineId: "tiler", amount: 1000)

    private static let history = DriftHistory(
        usualOutflowDrift: 0.1, closedMonths: 3, priorStrength: 7, driftMad: 0.05, driftProfile: [0.25, 1]
    )

    private func details() -> BudgetDetails {
        var details = BudgetDetails(
            budget: TestDataFactory.createBudget(), transactions: [], budgetLines: [Self.income]
        )
        details.separatedAccounts = [SeparatedAccountMovements(
            accountId: "chantier", accountName: "Chantier Dupont", budgetLines: [Self.tiler], transactions: [Self.real]
        )]
        details.history = Self.history
        details.checkingDays = ["2026-11-05": 2]
        return details
    }

    private func loadedCoordinator(_ budgetId: String) async -> (BudgetDetailsCoordinator, MockBudgetService) {
        BudgetDetailCache.shared.invalidate(budgetId: budgetId)
        let budgetService = MockBudgetService()
        let coord = BudgetDetailsCoordinator(
            budgetId: budgetId, budgetService: budgetService, budgetLineService: MockBudgetLineService()
        )
        budgetService.stubbedDetails = details()
        await coord.dispatch(.reloadCurrentBudget)
        return (coord, budgetService)
    }

    @Test("deleting a separated prévision keeps the disponible while the undo toast is up")
    func softDeleteSeparatedLine_keepsTheDisponible() async {
        let (coord, _) = await loadedCoordinator("pul389-delete")
        #expect(coord.dataStore.metrics.remaining == 6000)

        let ctx = ToastContext(toastManager: ToastManager(), presentationCurrency: .chf, amountsHidden: false)
        await coord.dispatch(.softDeleteBudgetLine(Self.tiler, ctx))

        #expect(coord.dataStore.metrics.remaining == 6000)
        #expect(coord.dataStore.separatedSections.first?.transactions.map(\.id) == ["real"])
        BudgetDetailCache.shared.invalidate(budgetId: "pul389-delete")
    }

    @Test("a reload inside the undo window keeps the separated sections and the other fields")
    func reloadDuringUndoWindow_keepsSeparatedSections() async {
        let (coord, budgetService) = await loadedCoordinator("pul389-reload")
        let other = TestDataFactory.createBudgetLine(id: "other", amount: 50)
        let ctx = ToastContext(toastManager: ToastManager(), presentationCurrency: .chf, amountsHidden: false)
        await coord.dispatch(.softDeleteBudgetLine(other, ctx))

        var served = details()
        served.budgetLines.append(other)
        served.separatedAccounts[0] = SeparatedAccountMovements(
            accountId: "chantier", accountName: "Chantier Dupont",
            budgetLines: [Self.tiler, other], transactions: [Self.real]
        )
        let filtered = coord.filteringPendingSoftDeletions(from: served)
        #expect(filtered.budgetLines.map(\.id) == ["salary"])
        #expect(filtered.separatedAccounts.first?.budgetLines.map(\.id) == ["tiler"])
        #expect(filtered.history == Self.history)
        #expect(filtered.checkingDays == ["2026-11-05": 2])

        budgetService.stubbedDetails = served
        await coord.dispatch(.reloadCurrentBudget)
        #expect(coord.dataStore.separatedSections.map(\.accountId) == ["chantier"])
        BudgetDetailCache.shared.invalidate(budgetId: "pul389-reload")
    }

    @Test("a reload inside the undo window keeps the freed real on its separated account")
    func reloadAfterSoftDeletingSeparatedLine_keepsTheDisponible() async {
        let (coord, budgetService) = await loadedCoordinator("pul389-freed")
        let ctx = ToastContext(toastManager: ToastManager(), presentationCurrency: .chf, amountsHidden: false)
        await coord.dispatch(.softDeleteBudgetLine(Self.tiler, ctx))

        budgetService.stubbedDetails = details()
        await coord.dispatch(.reloadCurrentBudget)

        #expect(coord.dataStore.metrics.remaining == 6000)
        #expect(coord.dataStore.separatedSections.map(\.accountId) == ["chantier"])
        BudgetDetailCache.shared.invalidate(budgetId: "pul389-freed")
    }
}
