import Foundation
@testable import Pulpe
import Testing

@Suite("Asset transfer wire contract")
struct AssetTransferCodableTests {
    private func decoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }

    private func encoded(_ value: some Encodable) throws -> String {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.sortedKeys]
        return String(data: try encoder.encode(value), encoding: .utf8) ?? ""
    }

    @Test
    func create_leavesTheInstantOut_forToday() throws {
        let today = AssetTransferCreate(fromAssetId: "a", toAssetId: "b", amount: 600)
        #expect(try encoded(today) == #"{"amount":600,"fromAssetId":"a","toAssetId":"b"}"#)

        let past = AssetTransferCreate(
            fromAssetId: "a", toAssetId: "b", amount: 600,
            transferredAt: ISO8601DateFormatter().date(from: "2026-11-09T23:00:00Z")
        )
        #expect(try encoded(past).contains(#""transferredAt":"2026-11-09T23:00:00Z""#))
    }

    @Test
    func update_sendsOnlyTheKeysThatChanged_andNullForToday() throws {
        #expect(try encoded(AssetTransferUpdate(amount: 700)) == #"{"amount":700}"#)
        #expect(try encoded(AssetTransferUpdate(transferredAt: .some(nil))) == #"{"transferredAt":null}"#)
        #expect(try encoded(AssetTransferUpdate(fromAssetId: "a", toAssetId: "b"))
            == #"{"fromAssetId":"a","toAssetId":"b"}"#)
        #expect(AssetTransferUpdate().isEmpty)
    }

    @Test
    func assetCreate_sendsFundedFromAssetId_onlyWhenSet() throws {
        let plain = AssetCreate(
            name: "Chantier", categoryId: "c", currency: .chf, direction: .own, inPulpe: false, value: 3000
        )
        var funded = plain
        funded.fundedFromAssetId = "compte-courant"

        #expect(!(try encoded(plain)).contains("fundedFromAssetId"))
        #expect(try encoded(funded).contains(#""fundedFromAssetId":"compte-courant""#))
    }

    private static let asset = """
    {"id":"cc","categoryId":"c1","name":"Compte courant","currency":"CHF","direction":"own","inPulpe":true,
    "archivedAt":null,"latestValue":4400,"recordedValue":5000,"latestRecordedAt":"2026-11-01T08:00:00Z",
    "convertedValue":4400}
    """

    private func page(entries: String) throws -> AssetHistory {
        let json = #"{"asset":\#(Self.asset),"entries":[\#(entries)],"nextCursor":null}"#
        return try decoder().decode(AssetHistory.self, from: Data(json.utf8))
    }

    @Test
    func history_readsTheTransferAndItsLabel() throws {
        let entry = """
        {"type":"movement","id":"t1","at":"2026-11-12T09:00:00Z","name":"Virement vers Revolut","effect":-600,
        "supersededAt":null,"transfer":{"id":"t1","fromAssetId":"cc","toAssetId":"revolut","amount":600,
        "transferredAt":"2026-11-12T09:00:00Z","isCreation":false,
        "label":{"kind":"to","name":"Revolut","nameStartsWithVowel":false}}}
        """
        let history = try page(entries: entry)

        guard case let .movement(_, effect, _, transfer?) = try #require(history.entries.first).kind else {
            Issue.record("the transfer should be read")
            return
        }
        #expect(effect == -600)
        #expect(transfer.toAssetId == "revolut")
        #expect(transfer.label == AssetTransfer.Label(kind: .to, name: "Revolut", nameStartsWithVowel: false))
    }

    @Test
    func history_readsADeletedAccountAsANilName() throws {
        let entry = """
        {"type":"movement","id":"t1","at":"2026-11-12T09:00:00Z","name":"Création d'un compte supprimé",
        "effect":-3000,"supersededAt":null,"transfer":{"id":"t1","fromAssetId":"cc","toAssetId":null,
        "amount":3000,"transferredAt":"2026-11-12T09:00:00Z","isCreation":true,
        "label":{"kind":"creation","name":null,"nameStartsWithVowel":false}}}
        """
        guard case let .movement(_, _, _, transfer?) = try #require(page(entries: entry).entries.first).kind else {
            Issue.record("the transfer should be read")
            return
        }

        #expect(transfer.toAssetId == nil)
        #expect(transfer.label?.name == nil)
        #expect(transfer.isCreation)
    }

    @Test
    func history_stillReadsAnEntryWithoutTransfer_andRefusesAnUnknownType() throws {
        let plain = """
        {"type":"movement","id":"m1","at":"2026-11-12T09:00:00Z","name":"Courses","effect":-80,"supersededAt":null}
        """
        guard case let .movement(name, _, _, transfer) = try #require(page(entries: plain).entries.first).kind else {
            Issue.record("a plain movement should be read")
            return
        }
        #expect(name == "Courses")
        #expect(transfer == nil)

        let unknown = #"{"type":"mystery","id":"x","at":"2026-11-12T09:00:00Z"}"#
        #expect(throws: DecodingError.self) { try page(entries: unknown) }
    }

    @Test
    func transfer_decodesWithoutALabel_asTheWritesReturnIt() throws {
        let json = """
        {"id":"t1","fromAssetId":"cc","toAssetId":"revolut","amount":600,
        "transferredAt":"2026-11-12T09:00:00Z","isCreation":false}
        """
        let transfer = try decoder().decode(AssetTransfer.self, from: Data(json.utf8))

        #expect(transfer.label == nil)
        #expect(transfer.amount == 600)
    }
}
