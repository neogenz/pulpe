import Foundation
@testable import Pulpe

extension ReconcileAccountsFlow {
    /// A month without separated accounts: the tests that do not choose one read the step as it was.
    func comparison(
        realizedBalance: Decimal, lines: [BudgetLine], transactions: [Transaction], payDayOfMonth: Int? = nil
    ) -> Comparison? {
        comparison(
            realizedBalance: realizedBalance, lines: lines, transactions: transactions, payDayOfMonth: payDayOfMonth,
            separatedSections: [], currency: .chf
        )
    }
}
