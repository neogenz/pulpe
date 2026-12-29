@testable import Pulpe
import Testing

@MainActor
struct StoreRaceConditionTests {
    @Test("BudgetListStore reset keeps the newer load task reference")
    func budgetListStore_reset_doesNotClearNewerLoadTask() async {
        let service = MockBudgetService()
        service.gateSparse()
        service.sparseError = APIError.invalidResponse
        let store = BudgetListStore(budgetService: service)
        let staleLoad = Task { await store.forceRefresh() }
        await waitForCondition("First sparse fetch must enter the gate") { service.didEnterSparse }

        store.reset()
        service.sparseError = nil
        let currentLoad = Task { await store.forceRefresh() }
        await waitForCondition("New sparse fetch must enter after reset") {
            service.getBudgetsSparseCallCount == 2
        }
        service.releaseNextSparse()
        await staleLoad.value
        #expect(store.isLoading, "Stale completion must not hide the active post-reset load")
        #expect(store.error == nil, "Stale failure must not publish after reset")

        var coalescedLoadStarted = false
        let coalescedLoad = Task {
            coalescedLoadStarted = true
            await store.loadIfNeeded()
        }
        // Both tasks inherit MainActor, so the flag is observable only after
        // loadIfNeeded reaches its first suspension against the active load.
        await waitForCondition("Coalesced smart load must start") { coalescedLoadStarted }
        #expect(service.getBudgetsSparseCallCount == 2, "Smart load must retain and join the post-reset fetch")
        service.releaseSparse()
        await currentLoad.value
        await coalescedLoad.value

        #expect(store.isLoading == false)
    }

    @Test("BudgetListStore stops loading after overlapping refreshes and after a failed one")
    func budgetListStore_overlappingThenFailingRefresh_stopsLoading() async {
        let service = MockBudgetService()
        service.gateSparse()
        let store = BudgetListStore(budgetService: service)
        let staleLoad = Task { await store.forceRefresh() }
        await waitForCondition("First sparse fetch must enter the gate") { service.didEnterSparse }

        var secondLoadStarted = false
        let currentLoad = Task {
            secondLoadStarted = true
            await store.forceRefresh()
        }
        await waitForCondition("Second refresh must start while the first is held") { secondLoadStarted }
        #expect(store.isLoading)
        service.releaseSparse()
        await staleLoad.value
        await currentLoad.value

        #expect(store.isLoading == false)
        #expect(store.error == nil, "A superseded refresh is not an error")

        service.sparseError = APIError.invalidResponse
        await store.forceRefresh()

        #expect(store.isLoading == false)
        #expect(store.error != nil)
    }
}
