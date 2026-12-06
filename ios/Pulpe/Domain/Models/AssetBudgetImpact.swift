import Foundation

/// What a change of side does to the budget, read from the server before saving (PUL-390).
struct AssetBudgetImpact: Decodable, Equatable, Sendable {
    struct Available: Decodable, Equatable, Sendable {
        let before: Decimal
        let after: Decimal
    }

    let movementCount: Int
    let firstMonth: BudgetPeriod?
    let lastMonth: BudgetPeriod?
    let currentMonth: BudgetPeriod
    /// `nil` without a budget for `currentMonth`, or when nothing moves.
    let available: Available?

    /// Nothing moves without a movement: the save or the deletion then goes straight through (CA8).
    var announces: Bool { movementCount > 0 }
}
