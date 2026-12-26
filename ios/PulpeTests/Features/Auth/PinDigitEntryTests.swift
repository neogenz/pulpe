import Foundation
@testable import Pulpe
import Testing

@MainActor
struct PinDigitEntryTests {
    /// A digit typed too early would become the first digit of the next code.
    @Test func append_ignoresDigits_whileSubmittingAndWhileAnErrorShows() async {
        let entry = PinDigitEntry()
        let submission = AsyncStream<Void>.makeStream()
        for digit in 0..<PinConstants.length {
            entry.append(digit) {
                entry.clear()
                for await _ in submission.stream {}
                entry.showError("Code refusé")
            }
        }
        await waitForCondition("the last digit never submitted") { entry.digits.isEmpty }

        entry.append(9) {}
        #expect(entry.digits.isEmpty)

        submission.continuation.finish()
        await waitForCondition("the submission never ended") { !entry.isSubmitting }
        entry.append(9) {}
        #expect(entry.isError)
        #expect(entry.digits.isEmpty)
    }
}
