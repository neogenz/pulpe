import Foundation
@testable import Pulpe
import Testing

/// What the list keeps of each goal's progression when it cannot read it again.
@MainActor
@Suite("SavingsGoalStore progressions")
struct SavingsGoalStoreProgressTests {
    private func makeGoal(
        id: String, targetAmount: Decimal = 1_000, targetDate: String = "2099-01-01"
    ) -> SavingsGoal {
        SavingsGoal(
            id: id, userId: "user", name: "Goal", targetAmount: targetAmount, targetDate: targetDate,
            status: .active, createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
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

    /// Its facts are drawn from both: « Échéance passée » would outlive the date just moved.
    @Test("offline, a goal whose target or deadline changed loses the progression last read", arguments: [
        (Decimal(2_000), "2099-01-01"), (1_000, "2100-01-01"),
    ])
    func refreshProgress_dropsWhatTheGoalNoLongerMatches(targetAmount: Decimal, targetDate: String) async {
        let service = MockSavingsGoalService()
        service.stubbedGoals = [makeGoal(id: "g1")]
        service.stubbedProgress = Self.lastRead
        let store = SavingsGoalStore(service: service)
        await store.forceRefresh()
        await store.refreshProgress()
        #expect(store.progressById["g1"]?.confirmed == 300)

        service.stubbedGoals = [makeGoal(id: "g1", targetAmount: targetAmount, targetDate: targetDate)]
        service.getProgressError = URLError(.notConnectedToInternet)
        await store.forceRefresh()
        await store.refreshProgress()
        #expect(store.progressById.isEmpty)
    }

    /// `create` appends a goal that a refresh may have brought in the meantime.
    @Test("a goal listed twice keeps its progression")
    func refreshProgress_readsAGoalListedTwice() async {
        let service = MockSavingsGoalService()
        service.stubbedGoals = [makeGoal(id: "g1"), makeGoal(id: "g1")]
        service.stubbedProgress = Self.lastRead
        let store = SavingsGoalStore(service: service)
        await store.forceRefresh()
        await store.refreshProgress()
        #expect(store.progressById.mapValues(\.confirmed) == ["g1": 300])
    }
}
