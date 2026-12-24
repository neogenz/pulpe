import Foundation
@testable import Pulpe
import Testing

@Suite("Separated accounts wire contract")
struct SeparatedAccountsCodableTests {
    private func decoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }

    private let budget = """
    "id": "b1", "month": 11, "year": 2026, "description": "Novembre", "templateId": "t1",
    "endingBalance": null, "createdAt": "2026-11-01T08:00:00Z", "updatedAt": "2026-11-01T08:00:00Z",
    "userId": "u1", "rollover": 0, "previousBudgetId": null
    """

    private let line = """
    {"id": "l1", "budgetId": "b1", "templateLineId": null, "savingsGoalId": null, "name": "Carreleur",
     "amount": 3000, "kind": "expense", "recurrence": "one_off", "isManuallyAdjusted": false,
     "checkedAt": null, "createdAt": "2026-11-01T08:00:00Z", "updatedAt": "2026-11-01T08:00:00Z",
     "accountId": "chantier"}
    """

    @Test
    func details_readSections_andNoneWhenTheFieldIsAbsent() throws {
        let withSections = """
        {"budget": {\(budget)}, "transactions": [], "budgetLines": [],
         "separatedAccounts": [{"accountId": "chantier", "accountName": "Chantier Dupont",
                                "budgetLines": [\(line)], "transactions": []}],
         "history": null}
        """
        let without = """
        {"budget": {\(budget)}, "transactions": [], "budgetLines": [], "history": null}
        """

        let read = try decoder().decode(BudgetDetails.self, from: Data(withSections.utf8))
        let old = try decoder().decode(BudgetDetails.self, from: Data(without.utf8))

        #expect(read.separatedAccounts.map(\.accountName) == ["Chantier Dupont"])
        #expect(read.separatedAccounts.first?.budgetLines.first?.accountId == "chantier")
        #expect(old.separatedAccounts.isEmpty)
    }

    @Test
    func templateLines_readSectionsBesideData_andNoneWhenAbsent() throws {
        let templateLine = """
        {"id": "tl1", "templateId": "t1", "name": "Assurance chantier", "amount": 200, "kind": "expense",
         "recurrence": "fixed", "description": "", "createdAt": "2026-11-01T08:00:00Z",
         "updatedAt": "2026-11-01T08:00:00Z", "accountId": "chantier"}
        """
        let withSections = """
        {"success": true, "data": [],
         "separatedAccounts": [{"accountId": "chantier", "accountName": "Chantier Dupont", "lines": [\(templateLine)]}]}
        """
        let without = #"{"success": true, "data": []}"#

        let read = try decoder().decode(TemplateLinesResponse.self, from: Data(withSections.utf8))
        let old = try decoder().decode(TemplateLinesResponse.self, from: Data(without.utf8))

        #expect(read.separatedAccounts.first?.lines.map(\.name) == ["Assurance chantier"])
        #expect(old.separatedAccounts.isEmpty)
    }

    @Test
    func netWorth_readsRatesByCurrency_andNoneWhenAbsent() throws {
        let base = """
        "totals": {"baseCurrency": "CHF", "gross": 1, "debts": 0, "net": 1, "incomplete": false},
        "categories": [], "assets": []
        """
        let withRates = try decoder().decode(
            NetWorth.self, from: Data(#"{\#(base), "rates": {"EUR": 0.95, "XXX": 3}}"#.utf8)
        )
        let withoutRates = try decoder().decode(NetWorth.self, from: Data("{\(base)}".utf8))

        #expect(withRates.rates == [.eur: Decimal(string: "0.95")])
        #expect(withoutRates.rates.isEmpty)
    }

    @Test
    func assetWrites_carryTheSetting() throws {
        let create = AssetCreate(
            name: "Chantier", categoryId: "c1", currency: .chf, direction: .own, inPulpe: false, value: 1,
            separatedFromBudget: true
        )
        let json = try #require(String(bytes: JSONEncoder().encode(create), encoding: .utf8))
        let update = try #require(String(bytes: JSONEncoder().encode(AssetUpdate(name: "x")), encoding: .utf8))

        #expect(json.contains(#""separatedFromBudget":true"#))
        #expect(!update.contains("separatedFromBudget"))
    }

    @Test
    func earlierSeparatedMonths_decodeTheirMonthAndSections() throws {
        let json = """
        {"success": true, "data": [{"budgetId": "b10", "month": 10, "year": 2026,
          "separatedAccounts": [{"accountId": "chantier", "accountName": "Chantier Dupont",
                                 "budgetLines": [\(line)], "transactions": []}]}]}
        """

        let read = try decoder().decode(APIResponse<[EarlierSeparatedMonth]>.self, from: Data(json.utf8)).data

        #expect(read?.map(\.month) == [10])
        #expect(read?.first?.year == 2026)
        #expect(read?.first?.separatedAccounts.first?.budgetLines.map(\.name) == ["Carreleur"])
    }
}
