import Foundation
@testable import Pulpe

/// Canned JSON payloads for the PUL-17 spread contract. Used by `BudgetLineSpreadRequestTests`
/// (what goes out) and `BudgetLineSpreadResponseTests` (what comes back).
enum BudgetLineSpreadFixtures {
    static let groupId =
        UUID(uuidString: "11111111-2222-3333-4444-555555555555") ?? UUID()

    /// A `{ spreadGroupId, lines[2], createdBudgets[1], skippedMonths[1] }` payload.
    static func successResponseData() -> Data {
        let json = """
        {
          "success": true,
          "data": {
            "spreadGroupId": "\(groupId.uuidString)",
            "lines": [
              \(lineJSON(id: "line-jun", budgetId: "budget-jun")),
              \(lineJSON(id: "line-jul", budgetId: "budget-jul"))
            ],
            "createdBudgets": [
              \(budgetJSON(id: "budget-jul", month: 7))
            ],
            "skippedMonths": [{ "month": 8, "year": 2026 }]
          }
        }
        """
        return Data(json.utf8)
    }

    /// A `{ spreadGroupId, lines[1], createdBudgets[], skippedMonths[] }` payload.
    static func responseDataNoSkips() -> Data {
        let json = """
        {
          "success": true,
          "data": {
            "spreadGroupId": "\(groupId.uuidString)",
            "lines": [ \(lineJSON(id: "line-jun", budgetId: "budget-jun")) ],
            "createdBudgets": [],
            "skippedMonths": []
          }
        }
        """
        return Data(json.utf8)
    }

    static func lineJSON(id: String, budgetId: String) -> String {
        """
        {
          "id": "\(id)",
          "budgetId": "\(budgetId)",
          "templateLineId": null,
          "savingsGoalId": null,
          "name": "Impôts",
          "amount": 80,
          "kind": "expense",
          "recurrence": "one_off",
          "isManuallyAdjusted": false,
          "checkedAt": null,
          "createdAt": "2026-06-01T00:00:00Z",
          "updatedAt": "2026-06-01T00:00:00Z",
          "spreadGroupId": "\(groupId.uuidString)"
        }
        """
    }

    static func budgetJSON(id: String, month: Int) -> String {
        """
        {
          "id": "\(id)",
          "month": \(month),
          "year": 2026,
          "description": "Budget",
          "userId": "user-1",
          "templateId": "template-1",
          "endingBalance": null,
          "rollover": null,
          "remaining": null,
          "previousBudgetId": null,
          "createdAt": "2026-06-01T00:00:00Z",
          "updatedAt": "2026-06-01T00:00:00Z"
        }
        """
    }
}

/// Decoded mirror of the outgoing `BudgetLineSpreadCreate` JSON. Decoding the
/// recorded request body (rather than reaching into the `Encodable`) proves the
/// actual wire shape the backend receives.
struct DecodedSpreadBody: Decodable {
    struct MonthRef: Decodable {
        let year: Int
        let month: Int
    }

    let name: String
    let kind: String
    let mode: String
    let months: [MonthRef]
    let perMonthAmount: Decimal?
    let perMonthOriginalAmount: Decimal?
    let totalAmount: Decimal?
    let totalOriginalAmount: Decimal?
    let originalCurrency: String?
    let targetCurrency: String?
    let exchangeRate: Decimal?
    let spreadGroupId: String
}
