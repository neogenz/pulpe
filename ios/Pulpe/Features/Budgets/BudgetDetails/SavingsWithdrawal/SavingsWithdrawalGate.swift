import Foundation

/// Whether the month offers « Couvrir avec mon épargne » (PUL-292, CA1): a deficit, to the cent, on
/// the current month or one to come. Pure so the rule is testable without a view. An existing
/// withdrawal does not hide it: a month can dip back into deficit after a first one.
enum SavingsWithdrawalGate {
    static func shouldOffer(balance: Decimal, isCurrentOrFutureMonth: Bool) -> Bool {
        balance.rounded(2) < 0 && isCurrentOrFutureMonth
    }
}
