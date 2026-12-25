import Foundation
@testable import Pulpe
import Testing

struct CurrentMonthStoreLogicTests {
    // MARK: - Days Remaining Logic

    // These call the real store — earlier versions re-implemented the formula inline,
    // which silently preserved the timestamp-vs-midnight truncation bug it had.

    @Test @MainActor func daysRemaining_staysWithinMonthBounds() {
        let store = CurrentMonthStore()
        let days = store.daysRemaining()
        #expect(days >= 1)
        #expect(days <= 31)
    }

    @Test @MainActor func daysRemaining_onFirstDayOfMonth_returnsFullMonth() throws {
        let store = CurrentMonthStore()
        let firstOfJuly = try #require(Calendar.current.date(from: DateComponents(
            year: 2026, month: 7, day: 1, hour: 9
        )))
        #expect(store.daysRemaining(now: firstOfJuly) == 31)
    }
}
