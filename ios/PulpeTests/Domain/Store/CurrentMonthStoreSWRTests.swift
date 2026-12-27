import Foundation
@testable import Pulpe
import Testing

/// Tests actual `CurrentMonthStore` behavior.
/// Since `BudgetService` is a concrete actor that can't be mocked, these tests
/// exercise the store against the real (unavailable) backend. We verify loading
/// state transitions and error handling.
@Suite(.serialized)
@MainActor
struct CurrentMonthStoreSWRIntegrationTests {
    @Test func store_initialState_hasNoCacheAndNoError() {
        let store = CurrentMonthStore()

        #expect(store.contentState == .idle, "Initial contentState should be .idle")
        #expect(store.budget == nil, "Initial budget should be nil")
        #expect(store.budgetLines.isEmpty, "Initial budgetLines should be empty")
        #expect(store.transactions.isEmpty, "Initial transactions should be empty")
        #expect(store.error == nil, "Initial error should be nil")
        #expect(store.isLoading == false, "Initial isLoading should be false")
    }

    @Test func loadIfNeeded_withoutCache_triggersLoad() async {
        let store = CurrentMonthStore()

        #expect(store.isLoading == false, "Initial state should not be loading")

        await store.loadIfNeeded()

        #expect(store.isLoading == false, "After completion, isLoading should be false")
        // Without a running backend, an error is expected
        #expect(store.error != nil, "Without backend, loadIfNeeded should set an error")
    }

    @Test func forceRefresh_setsErrorOnApiFailure() async {
        let store = CurrentMonthStore()

        #expect(store.error == nil, "Initial state should have no error")

        await store.forceRefresh()

        #expect(store.error != nil, "forceRefresh without backend should set error")
        #expect(store.isLoading == false, "isLoading should be reset after completion")
    }

    @Test func forceRefresh_concurrentCalls_completeWithConsistentState() async {
        let store = CurrentMonthStore()

        // Launch two concurrent forceRefresh calls
        async let refresh1: Void = store.forceRefresh()
        async let refresh2: Void = store.forceRefresh()

        _ = await (refresh1, refresh2)

        #expect(store.isLoading == false, "After concurrent forceRefresh calls, isLoading should be false")
        #expect(store.error != nil, "Without backend, concurrent refreshes should produce an error")
    }

    @Test func loadIfNeeded_calledTwice_bothCompleteWithError() async throws {
        let store = CurrentMonthStore()

        // First load (without backend, sets error)
        await store.forceRefresh()
        try #require(store.error != nil, "Setup: first load should set error without backend")

        // Second load via loadIfNeeded
        await store.loadIfNeeded()
        #expect(store.error != nil, "Second load should also have error without backend")
        #expect(store.isLoading == false, "isLoading should be false after both loads complete")
    }
}
