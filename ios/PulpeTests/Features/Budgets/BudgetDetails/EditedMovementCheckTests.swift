import Foundation
@testable import Pulpe
import Testing

/// « Déjà sur mon compte » in the movement edit sheet: the save points or unpoints after the
/// PATCH only when the switch no longer matches, and « Reporter » follows the switch.
@Suite(.serialized)
@MainActor
struct EditedMovementCheckTests {
    private func coordinator(with tx: Transaction, service: MockTransactionService) async -> BudgetDetailsCoordinator {
        let coord = BudgetDetailsCoordinator(budgetId: tx.budgetId, transactionService: service)
        await coord.dispatch(.addTransaction(tx))
        return coord
    }

    private var update: TransactionUpdate {
        EditTransactionLogic.buildUpdate(
            name: "Café", amount: 6, kind: .expense, transactionDate: Date(), conversion: nil
        )
    }

    @Test
    func save_switchTurnedOn_pointsAfterTheUpdate() async throws {
        let service = MockTransactionService()
        let tx = TestDataFactory.createTransaction(id: "tx-edit", isChecked: false)
        service.stubbedToggle = TestDataFactory.createTransaction(id: tx.id, isChecked: true)
        let coord = await coordinator(with: tx, service: service)

        try await coord.saveEditedTransaction(id: tx.id, data: update, isChecked: true)

        #expect(service.toggledIds == [tx.id])
        #expect(coord.dataStore.transactions.first?.isChecked == true)
    }

    @Test
    func save_switchTurnedOff_unpointsAfterTheUpdate() async throws {
        let service = MockTransactionService()
        let tx = TestDataFactory.createTransaction(id: "tx-edit", isChecked: true)
        service.stubbedUpdated = TestDataFactory.createTransaction(id: tx.id, isChecked: true)
        service.stubbedToggle = TestDataFactory.createTransaction(id: tx.id, isChecked: false)
        let coord = await coordinator(with: tx, service: service)

        try await coord.saveEditedTransaction(id: tx.id, data: update, isChecked: false)

        #expect(service.toggledIds == [tx.id])
        #expect(coord.dataStore.transactions.first?.isChecked == false)
    }

    @Test
    func save_switchUnchanged_sendsNoPointing() async throws {
        let service = MockTransactionService()
        let tx = TestDataFactory.createTransaction(id: "tx-edit", isChecked: false)
        let coord = await coordinator(with: tx, service: service)

        try await coord.saveEditedTransaction(id: tx.id, data: update, isChecked: false)

        #expect(service.toggledIds.isEmpty)
    }

    @Test
    func postpone_followsTheSwitch() {
        let free = TestDataFactory.createTransaction(isChecked: false)
        let pointed = TestDataFactory.createTransaction(isChecked: true)
        let linked = TestDataFactory.createTransaction(budgetLineId: "line", isChecked: false)

        #expect(EditTransactionLogic.canPostpone(free, isCheckedInSheet: false))
        #expect(!EditTransactionLogic.canPostpone(free, isCheckedInSheet: true))
        #expect(!EditTransactionLogic.canPostpone(pointed, isCheckedInSheet: false))
        #expect(!EditTransactionLogic.canPostpone(linked, isCheckedInSheet: false))
    }
}
