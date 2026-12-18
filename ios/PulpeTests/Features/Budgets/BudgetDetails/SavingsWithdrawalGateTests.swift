@testable import Pulpe
import Testing

/// When the month offers « Couvrir avec mon épargne » (PUL-292). Pure so it locks without a
/// view. An existing pioche is deliberately NOT an input: the offer returns whenever the
/// current/future month dips back into deficit.
struct SavingsWithdrawalGateTests {
    @Test func offersOnCurrentOrFutureDeficit() {
        #expect(SavingsWithdrawalGate.shouldOffer(balance: -500, isCurrentOrFutureMonth: true))
    }

    @Test func hiddenWithoutDeficit() {
        #expect(!SavingsWithdrawalGate.shouldOffer(balance: 0, isCurrentOrFutureMonth: true))
    }

    @Test func deficitGateUsesCentPrecision() {
        #expect(!SavingsWithdrawalGate.shouldOffer(balance: -0.004, isCurrentOrFutureMonth: true))
        #expect(SavingsWithdrawalGate.shouldOffer(balance: -0.01, isCurrentOrFutureMonth: true))
    }

    @Test func hiddenOnPastMonth() {
        #expect(!SavingsWithdrawalGate.shouldOffer(balance: -500, isCurrentOrFutureMonth: false))
    }
}
