import Foundation

/// Which amount the user typed: a per-month figure (server replicates it) or a
/// TOTAL the server divides cents-preservingly over the selected months (PUL-17
/// dual-mode). The raw values are the wire contract — keep 1:1 with the backend.
enum SpreadAmountKind: String, Encodable, Sendable {
    case perMonth
    case total
}

/// Request body for `POST /budget-lines/spread`. `kind` excludes `.income`
/// (revenu lissé hors scope V1). Two amount modes share this body (PUL-17 dual):
/// - `mode == .perMonth`: `perMonthAmount` set, the server replicates it per month;
/// - `mode == .total`: `totalAmount` set, the server divides it cents-preservingly.
/// A single frozen FX trio (figé) covers every month; the `*OriginalAmount` mirror
/// of the active amount is present only in full-FX (multi-currency) spreads.
///
/// `spreadGroupId` is the client-minted idempotency key (PUL-17): one stable uuid
/// per create intent, replayed verbatim on every retry so the server REPLAYS the
/// existing group instead of duplicating it (cf. docs/SPREAD.md « Idempotence »).
/// Lowercased to mirror the web's `crypto.randomUUID()` byte-for-byte.
struct BudgetLineSpreadCreate: Encodable, Sendable {
    let name: String
    let kind: TransactionKind
    var savingsGoalId: String?
    var assetId: String?
    /// Tri-state (PUL-378), see `TransactionCreate.accountId`.
    var accountId: String??
    var mode = SpreadAmountKind.perMonth
    let months: [BudgetPeriod]
    var perMonthAmount: Decimal?
    var perMonthOriginalAmount: Decimal?
    var totalAmount: Decimal?
    var totalOriginalAmount: Decimal?
    var originalCurrency: SupportedCurrency?
    var targetCurrency: SupportedCurrency?
    var exchangeRate: Decimal?
    var spreadGroupId = UUID().uuidString.lowercased()
}

/// Request body for the from-existing spread endpoints
/// (`POST /budget-lines/:id/spread`, `POST /transactions/:id/spread`). N ≥ 2 —
/// lisser sur 1 mois est un no-op. The window starts at M0 toward the future
/// only (never rewrites a closed month). The client sends only the periods; the server
/// reads the source's total T and redistributes it into T/N, then deletes the source.
struct SpreadFromExistingCreate: Encodable, Sendable {
    let periods: [BudgetPeriod]
}

/// Response of the fan-out: the created lines, the budgets auto-created from the
/// user's default template, and the months skipped for lack of a default template.
struct BudgetLineSpreadResponse: Decodable, Sendable {
    let spreadGroupId: UUID
    let lines: [BudgetLine]
    let createdBudgets: [Budget]
    let skippedMonths: [BudgetPeriod]
}
