import Foundation
@testable import Pulpe

/// The case set the transfer specs share (same numbers as the TS specs and the formula twins): we are on
/// 12 November 2026 at 09:00 UTC in Zurich, base CHF, 1 EUR = 0.94 CHF.
enum TransferFixtures {
    static func date(_ iso: String) -> Date {
        ISO8601DateFormatter().date(from: iso) ?? .distantPast
    }

    static let zurich: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Europe/Zurich") ?? .gmt
        return calendar
    }()

    static let now = date("2026-11-12T09:00:00Z")
    static let rates: [SupportedCurrency: Decimal] = [.eur: Decimal(string: "0.94") ?? 1]

    static func account(
        _ id: String,
        _ name: String,
        separated: Bool = false,
        currency: SupportedCurrency = .chf,
        direction: AssetDirection = .own,
        latestValue: Decimal,
        recordedAt: Date = date("2026-11-01T08:00:00Z"),
        archivedAt: Date? = nil
    ) -> Asset {
        TestDataFactory.makeAsset(
            id: id, name: name, currency: currency, direction: direction, archivedAt: archivedAt,
            latestValue: latestValue, latestRecordedAt: recordedAt, separatedFromBudget: separated
        )
    }

    static let courant = account("compte-courant", "Compte courant", latestValue: 5000)
    static let revolut = account("revolut", "Revolut", latestValue: 200, recordedAt: date("2026-11-11T08:00:00Z"))
    static let dupont = account("chantier-dupont", "Chantier Dupont", separated: true, latestValue: 20000)
    static let martin = account(
        "chantier-martin", "Chantier Martin", separated: true, latestValue: 3000,
        recordedAt: date("2026-11-12T08:30:00Z")
    )
    static let lyon = account(
        "chantier-lyon", "Chantier Lyon", separated: true, currency: .eur, latestValue: 1000,
        recordedAt: date("2026-11-05T08:00:00Z")
    )
    static let credit = account("credit-auto", "Crédit auto", direction: .owe, latestValue: 12000)
    static let ancien = account("ancien", "Ancien", latestValue: 300, archivedAt: date("2026-11-30T08:00:00Z"))
    static let book = [courant, revolut, dupont, martin, lyon, credit, ancien]

    static func stored(
        _ amount: Decimal,
        from: String?,
        to: String?,
        at: Date = now,
        isCreation: Bool = false,
        label: AssetTransfer.Label? = nil
    ) -> AssetTransfer {
        AssetTransfer(
            id: "transfer-1", fromAssetId: from, toAssetId: to, amount: amount, transferredAt: at,
            isCreation: isCreation, label: label
        )
    }
}
