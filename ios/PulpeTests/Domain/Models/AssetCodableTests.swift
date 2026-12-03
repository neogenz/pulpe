import Foundation
@testable import Pulpe
import Testing

@Suite("Asset wire contract")
struct AssetCodableTests {
    private func decoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }

    @Test
    func netWorth_decodesEveryField_andNullsAsNil() throws {
        let json = """
        {
          "totals": {"baseCurrency": "CHF", "gross": 1500.5, "debts": 200, "net": 1300.5, "incomplete": true},
          "categories": [{"id": "c1", "name": "Comptes", "total": 1300.5}],
          "assets": [
            {
              "id": "a1", "categoryId": "c1", "name": "UBS", "currency": "CHF", "direction": "own",
              "inPulpe": true, "archivedAt": null, "latestValue": 10500, "recordedValue": 10000,
              "latestRecordedAt": "2026-11-03T10:00:00Z", "convertedValue": 10500, "suggestion": null
            },
            {
              "id": "a2", "categoryId": "c1", "name": "Revolut", "currency": "EUR", "direction": "own",
              "inPulpe": false, "archivedAt": null, "latestValue": 300, "recordedValue": 300,
              "latestRecordedAt": "2026-11-01T10:00:00Z", "convertedValue": null, "suggestion": null
            },
            {
              "id": "a3", "categoryId": "c1", "name": "Prêt", "currency": "CHF", "direction": "owe",
              "inPulpe": false, "archivedAt": "2026-10-01T08:00:00Z", "latestValue": 200, "recordedValue": 200,
              "latestRecordedAt": "2026-10-01T08:00:00Z", "convertedValue": 200, "suggestion": null
            }
          ]
        }
        """

        let netWorth = try decoder().decode(NetWorth.self, from: Data(json.utf8))

        #expect(netWorth.totals.baseCurrency == .chf)
        #expect(netWorth.totals.net == Decimal(string: "1300.5"))
        #expect(netWorth.totals.incomplete)
        #expect(netWorth.categories.first?.total == Decimal(string: "1300.5"))
        let first = try #require(netWorth.assets.first)
        #expect(first.latestValue == 10500)
        #expect(first.recordedValue == 10000)
        #expect(first.archivedAt == nil)
        #expect(netWorth.assets[1].currency == .eur)
        #expect(netWorth.assets[1].convertedValue == nil)
        #expect(netWorth.assets[2].direction == .owe)
        #expect(netWorth.assets[2].archivedAt != nil)
    }

    @Test
    func asset_readsSeparatedFromBudget_falseWhenAbsent() throws {
        let fields = """
        "categoryId": "c1", "name": "UBS", "currency": "CHF", "direction": "own", "inPulpe": false,
        "archivedAt": null, "latestValue": 1, "recordedValue": 1, "latestRecordedAt": "2026-11-03T10:00:00Z",
        "convertedValue": 1
        """
        let json = """
        [{"id": "before-pul-389", \(fields)}, {"id": "separated", \(fields), "separatedFromBudget": true}]
        """

        let assets = try decoder().decode([Asset].self, from: Data(json.utf8))

        #expect(assets.map(\.separatedFromBudget) == [false, true])
    }

    @Test
    func asset_readsHoldingAccountId_nilWhenAbsentOrNull() throws {
        let fields = """
        "categoryId": "c1", "name": "UBS", "currency": "CHF", "direction": "own", "inPulpe": false,
        "archivedAt": null, "latestValue": 1, "recordedValue": 1, "latestRecordedAt": "2026-11-03T10:00:00Z",
        "convertedValue": 1
        """
        let json = """
        [{"id": "v0-67", \(fields)}, {"id": "none", \(fields), "holdingAccountId": null},
         {"id": "held", \(fields), "holdingAccountId": "compte-pro"}]
        """

        let assets = try decoder().decode([Asset].self, from: Data(json.utf8))

        #expect(assets.map(\.holdingAccountId) == [nil, nil, "compte-pro"])
    }

    @Test
    func budgetImpact_decodesThePayloadOfCA1_andAnAbsentAvailable() throws {
        let ca1 = """
        {"movementCount": 3, "firstMonth": {"month": 10, "year": 2026}, "lastMonth": {"month": 11, "year": 2026},
         "currentMonth": {"month": 11, "year": 2026}, "available": {"before": 11000, "after": 6000}}
        """
        let none = """
        {"movementCount": 0, "firstMonth": null, "lastMonth": null,
         "currentMonth": {"month": 11, "year": 2026}, "available": null}
        """

        let impact = try decoder().decode(AssetBudgetImpact.self, from: Data(ca1.utf8))
        let empty = try decoder().decode(AssetBudgetImpact.self, from: Data(none.utf8))

        #expect(impact.movementCount == 3)
        #expect(impact.firstMonth == BudgetPeriod(month: 10, year: 2026))
        #expect(impact.available == .init(before: 11000, after: 6000))
        #expect(impact.announces)
        #expect(empty.firstMonth == nil && empty.available == nil)
        #expect(!empty.announces)
    }

    @Test
    func assetUpdate_withOnlyArchived_encodesOneKey() throws {
        let data = try JSONEncoder().encode(AssetUpdate(archived: true))

        #expect(String(data: data, encoding: .utf8) == #"{"archived":true}"#)
    }

    @Test
    func assetUpdate_holdingAccount_isTriState() throws {
        var link = AssetUpdate()
        link.holdingAccountId = .some("pro")
        var cleared = AssetUpdate()
        cleared.holdingAccountId = .some(nil)

        #expect(String(data: try JSONEncoder().encode(link), encoding: .utf8) == #"{"holdingAccountId":"pro"}"#)
        #expect(String(data: try JSONEncoder().encode(cleared), encoding: .utf8) == #"{"holdingAccountId":null}"#)
        #expect(String(data: try JSONEncoder().encode(AssetUpdate(archived: true)), encoding: .utf8)
            == #"{"archived":true}"#)
    }

    @Test
    func assetCreate_holdingAccountAndBudgetAnswer_areSentOnlyWhenSet() throws {
        let plain = AssetCreate(name: "A", categoryId: "c", currency: .chf, direction: .own, inPulpe: false, value: 1)
        var linked = plain
        linked.holdingAccountId = "pro"
        var answered = linked
        answered.fundedFromBudget = false

        let keys = { (create: AssetCreate) throws -> Set<String> in
            let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(create))
            return Set((json as? [String: Any] ?? [:]).keys)
        }
        #expect(try keys(plain).isDisjoint(with: ["holdingAccountId", "fundedFromBudget"]))
        #expect(try keys(linked).contains("holdingAccountId") && !keys(linked).contains("fundedFromBudget"))
        #expect(try keys(answered).contains("fundedFromBudget"))
        let body = String(data: try JSONEncoder().encode(answered), encoding: .utf8) ?? ""
        #expect(body.contains(#""fundedFromBudget":false"#))
    }
}
