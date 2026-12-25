import Foundation
@testable import Pulpe
import Testing

@Suite
@MainActor
struct CachedLoaderTests {
    @Test
    func aLoadStaysFreshUntilItIsInvalidated() async {
        let loader = CachedLoader(taskName: "Test.load")
        var applied: [Int] = []

        await loader.refresh { 7 } apply: { applied.append($0) }
        #expect(applied == [7])
        #expect(loader.isFresh)

        loader.invalidate()
        #expect(!loader.isFresh, "the next loadIfNeeded must ask the server again")
        #expect(loader.hasLoadedOnce)
    }

    @Test
    func aFailedLoadIsNotFreshAndTheNextOneClearsItsError() async {
        let loader = CachedLoader(taskName: "Test.load")

        await loader.refresh { () throws -> Int in throw APIError.invalidResponse } apply: { _ in }
        #expect(loader.error != nil)
        #expect(!loader.isFresh)
        #expect(!loader.isLoading)

        await loader.refresh { 7 } apply: { _ in }
        #expect(loader.error == nil)
    }
}
