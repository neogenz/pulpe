import Foundation

/// A transfer between two of my accounts, or the « Création de … » line of an account funded from
/// another (PUL-393). `fromAssetId` / `toAssetId` are `nil` once that account is deleted. Amounts
/// are in the currency of both accounts.
struct AssetTransfer: Codable, Identifiable, Hashable, Sendable {
    /// What a history line needs to name itself, for the account whose history it is. Only the
    /// history carries it; the French elision is decided by the server (`nameStartsWithVowel`).
    struct Label: Codable, Hashable, Sendable {
        enum Kind: String, Codable, Hashable, Sendable {
            case to, from, creation
        }

        let kind: Kind
        /// `nil`: the named account was deleted.
        let name: String?
        let nameStartsWithVowel: Bool
    }

    let id: String
    let fromAssetId: String?
    let toAssetId: String?
    let amount: Decimal
    let transferredAt: Date
    let isCreation: Bool
    var label: Label?
}

/// `transferredAt` is left out for today: the server writes its own « now ».
struct AssetTransferCreate: Codable, Hashable, Sendable {
    let fromAssetId: String
    let toAssetId: String
    let amount: Decimal
    var transferredAt: Date?
}

/// Only what changed is sent. `transferredAt`: absent keeps the instant, `.some(nil)` sends `null`
/// (today, the server's « now »), `.some(date)` a past day.
struct AssetTransferUpdate: Codable, Hashable, Sendable {
    var fromAssetId: String?
    var toAssetId: String?
    var amount: Decimal?
    var transferredAt: Date??

    var isEmpty: Bool { self == AssetTransferUpdate() }
}
