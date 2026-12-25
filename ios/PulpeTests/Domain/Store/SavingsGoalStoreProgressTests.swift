import Foundation
@testable import Pulpe
import Testing

/// What the list keeps of each goal's progression when it cannot read it again.
@MainActor
@Suite("SavingsGoalStore progressions")
struct SavingsGoalStoreProgressTests {
    private func makeGoal(
        id: String, targetAmount: Decimal = 1_000, targetDate: String = "2099-01-01", initialAmount: Decimal? = nil
    ) -> SavingsGoal {
        SavingsGoal(
            id: id, userId: "user", name: "Goal", targetAmount: targetAmount, targetDate: targetDate,
            status: .active, createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate,
            initialAmount: initialAmount
        )
    }

    @Test("offline, a goal keeps the progression last read; a deleted goal takes its own away")
    func refreshProgress_keepsWhatItCouldNotReadAgain() async throws {
        let service = MockSavingsGoalService()
        service.stubbedGoals = [makeGoal(id: "g1"), makeGoal(id: "g2")]
        service.stubbedProgress = Self.lastRead
        let store = SavingsGoalStore(service: service)
        await store.forceRefresh()
        await store.refreshProgress()
        #expect(store.progressById.mapValues(\.confirmed) == ["g1": 300, "g2": 300])

        service.getProgressError = URLError(.notConnectedToInternet)
        await store.refreshProgress()
        #expect(store.progressById.mapValues(\.confirmed) == ["g1": 300, "g2": 300])

        service.stubbedGoals = [makeGoal(id: "g2")]
        await store.forceRefresh()
        await store.refreshProgress()
        #expect(store.progressById.mapValues(\.confirmed) == ["g2": 300])
    }

    /// What `makeGoal` is saved against, with 300 set aside.
    private static let lastRead = TestDataFactory.createGoalProgress(
        confirmed: 300, targetAmount: 1_000, targetDate: "2099-01-01"
    )

    /// Its facts are drawn from them: « Échéance passée » would outlive the date just moved.
    @Test("offline, a goal measured from something else loses the progression last read", arguments: [
        (Decimal(2_000), "2099-01-01", nil), (1_000, "2100-01-01", nil),
        (1_000, "2099-01-01", Decimal(50)),
    ])
    func refreshProgress_dropsWhatTheGoalNoLongerMatches(
        targetAmount: Decimal, targetDate: String, initialAmount: Decimal?
    ) async {
        let service = MockSavingsGoalService()
        service.stubbedGoals = [makeGoal(id: "g1")]
        service.stubbedProgress = Self.lastRead
        let store = SavingsGoalStore(service: service)
        await store.forceRefresh()
        await store.refreshProgress()
        #expect(store.progressById["g1"]?.confirmed == 300)

        service.stubbedGoals = [
            makeGoal(id: "g1", targetAmount: targetAmount, targetDate: targetDate, initialAmount: initialAmount),
        ]
        service.getProgressError = URLError(.notConnectedToInternet)
        await store.forceRefresh()
        await store.refreshProgress()
        #expect(store.progressById.isEmpty)
    }

    /// Listed twice, it counted twice in « X mis de côté ».
    @Test("a goal the list read while it was being created is listed once")
    func create_replacesTheGoalARefreshBrought() async throws {
        let service = MockSavingsGoalService()
        service.stubbedGoals = [makeGoal(id: "goal-1")]
        let store = SavingsGoalStore(service: service)
        await store.forceRefresh()
        let created = try await store.create(SavingsGoalCreate(name: "Imprévus", status: .active))
        #expect(store.goals.map(\.id) == ["goal-1"])
        #expect(store.goals.first?.name == created.name)
    }
}
