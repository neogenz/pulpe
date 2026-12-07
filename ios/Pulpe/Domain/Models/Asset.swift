import Foundation

/// `own` = what I have; `owe` = what I owe, valued by the remaining balance.
enum AssetDirection: String, Codable, Sendable, Hashable {
    case own
    case owe
}

/// A category as read on the page: `total` is in the base currency.
struct AssetCategory: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let total: Decimal
}

/// A category as returned by writes: no amounts.
struct AssetCategoryRecord: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
}

/// An asset as read on the page. `latestValue` is the last entry plus what was checked since,
/// `recordedValue` the last entry itself (dated `latestRecordedAt`), both in the asset's own
/// currency. `convertedValue` is `latestValue` in the base currency, `nil` when no rate is
/// available. The deprecated `suggestion` key is ignored.
struct Asset: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let categoryId: String
    let name: String
    let currency: SupportedCurrency
    let direction: AssetDirection
    let inPulpe: Bool
    let archivedAt: Date?
    let latestValue: Decimal
    let recordedValue: Decimal
    let latestRecordedAt: Date
    let convertedValue: Decimal?
    /// Its movements stay out of « Disponible à dépenser » (PUL-389). `var` so the memberwise
    /// initializer keeps it optional.
    var separatedFromBudget = false
    /// « Son argent est sur » (PUL-388): the budget account where this separated account's money sits at
    /// the bank. `nil` for none, and for a server that does not send it.
    var holdingAccountId: String?
}

extension Asset {
    /// Hand-written so a payload served before PUL-389 reads `separatedFromBudget` as `false`.
    /// Declared in an extension to keep the memberwise initializer.
    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        categoryId = try container.decode(String.self, forKey: .categoryId)
        name = try container.decode(String.self, forKey: .name)
        currency = try container.decode(SupportedCurrency.self, forKey: .currency)
        direction = try container.decode(AssetDirection.self, forKey: .direction)
        inPulpe = try container.decode(Bool.self, forKey: .inPulpe)
        archivedAt = try container.decodeIfPresent(Date.self, forKey: .archivedAt)
        latestValue = try container.decode(Decimal.self, forKey: .latestValue)
        recordedValue = try container.decode(Decimal.self, forKey: .recordedValue)
        latestRecordedAt = try container.decode(Date.self, forKey: .latestRecordedAt)
        convertedValue = try container.decodeIfPresent(Decimal.self, forKey: .convertedValue)
        separatedFromBudget = try container.decodeIfPresent(Bool.self, forKey: .separatedFromBudget) ?? false
        holdingAccountId = try container.decodeIfPresent(String.self, forKey: .holdingAccountId)
    }
}

/// An asset as returned by writes: no amounts.
struct AssetRecord: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let categoryId: String
    let name: String
    let currency: SupportedCurrency
    let direction: AssetDirection
    let inPulpe: Bool
    let archivedAt: Date?
}

/// Totals in the base currency. `debts` is a positive magnitude; `net = gross - debts`.
/// `incomplete`: an active asset could not be converted and is left out of the totals.
struct NetWorthTotals: Codable, Hashable, Sendable {
    let baseCurrency: SupportedCurrency
    let gross: Decimal
    let debts: Decimal
    let net: Decimal
    let incomplete: Bool
}

struct NetWorth: Decodable, Hashable, Sendable {
    let totals: NetWorthTotals
    let categories: [AssetCategory]
    let assets: [Asset]
    /// Today's rate per foreign currency: base-currency units for one foreign unit. The base
    /// currency and a currency without a rate are absent. It is the rate of `convertedValue`.
    var rates: [SupportedCurrency: Decimal] = [:]
}

extension NetWorth {
    private enum CodingKeys: String, CodingKey {
        case totals, categories, assets, rates
    }

    /// A payload served before PUL-389 has no `rates`; a currency this app does not know is skipped.
    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        totals = try container.decode(NetWorthTotals.self, forKey: .totals)
        categories = try container.decode([AssetCategory].self, forKey: .categories)
        assets = try container.decode([Asset].self, forKey: .assets)
        let raw = try container.decodeIfPresent([String: Decimal].self, forKey: .rates) ?? [:]
        rates = raw.reduce(into: [:]) { result, entry in
            if let currency = SupportedCurrency(rawValue: entry.key) { result[currency] = entry.value }
        }
    }
}

// MARK: - Create/Update DTOs

struct AssetCreate: Codable, Hashable, Sendable {
    let name: String
    let categoryId: String
    let currency: SupportedCurrency
    let direction: AssetDirection
    let inPulpe: Bool
    /// First snapshot of the asset.
    let value: Decimal
    /// `true`: its movements stay out of « Disponible à dépenser » (PUL-389).
    var separatedFromBudget = false
    /// The account whose money opens this one (PUL-393): sent only while `creationSource` offers it.
    var fundedFromAssetId: String?
    /// « Son argent est sur » (PUL-388): the budget account where a separated account's money sits.
    var holdingAccountId: String?
    /// « Cet argent compte-t-il déjà dans ton budget ? » (PUL-393): sent only when the question was asked.
    var fundedFromBudget: Bool?
}

/// Currency and direction are frozen at creation. `nil` keys are omitted from the body.
struct AssetUpdate: Codable, Hashable, Sendable {
    var name: String?
    var categoryId: String?
    var inPulpe: Bool?
    var archived: Bool?
    var separatedFromBudget: Bool?
    /// Tri-state « Son argent est sur » (PUL-388), same contract as `BudgetLineUpdate.assetId`:
    /// `.some(nil)` sends an explicit `null`, `nil` omits the key.
    var holdingAccountId: String??
}

struct AssetSnapshotItem: Codable, Hashable, Sendable {
    let assetId: String
    let value: Decimal
}

struct AssetSnapshotsCreate: Codable, Hashable, Sendable {
    let items: [AssetSnapshotItem]
}

/// `recordedAt` is shared by every snapshot of the batch.
struct AssetSnapshotsResult: Codable, Hashable, Sendable {
    let recordedAt: Date
}

/// Body of a category create and rename.
struct AssetCategoryWrite: Codable, Hashable, Sendable {
    let name: String
}

// MARK: - Link from a prévision (PUL-366)

extension TransactionKind {
    /// The link to write for this kind: a Revenu carries none here (its origin is its own thing).
    func assetLink(_ assetId: String?) -> String? {
        self == .income ? nil : assetId
    }
}

/// Tri-state PATCH value: `nil` when the link did not move (key omitted, the stored
/// link survives), `.some(current)` otherwise (`.some(nil)` sends an explicit `null`).
func assetLinkChange(initial: String?, current: String?) -> String?? {
    initial == current ? nil : .some(current)
}

/// `assetLinkChange` for a line that may be an income: an income's origin is fixed at
/// creation, so while it stays an income the link is never touched. A change of nature always
/// states the link it keeps (`null` included): the server clears a link the PATCH does not mention
/// when the nature changes.
func lineAssetChange(
    initialKind: TransactionKind, kind: TransactionKind, initialAssetId: String?, assetId: String?
) -> String?? {
    if kind == .income, initialKind == .income { return nil }
    if kind != initialKind { return .some(kind.assetLink(assetId)) }
    return assetLinkChange(initial: initialAssetId, current: kind.assetLink(assetId))
}
