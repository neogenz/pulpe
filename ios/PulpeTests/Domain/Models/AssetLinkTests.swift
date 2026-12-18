import Foundation
import Testing

@testable import Pulpe

/// The `assetId` link of a prévision (PUL-366): which kinds can carry one, the tri-state
/// PATCH contract, and the wire bodies. The key is absent unless the link was written.
@Suite("Asset link on prévisions")
@MainActor
struct AssetLinkTests {
    // MARK: - Counterpart list (PUL-392)

    private static let book = [
        TestDataFactory.makeAsset(id: "courant", name: "Compte courant"),
        TestDataFactory.makeAsset(id: "livret", name: "Livret"),
        TestDataFactory.makeAsset(id: "credit", name: "Crédit auto", direction: .owe),
        TestDataFactory.makeAsset(id: "chantier", name: "Chantier Dupont", separatedFromBudget: true),
        TestDataFactory.makeAsset(id: "commun", name: "Compte commun", separatedFromBudget: true)
    ]

    private func loadedStore() async -> AssetStore {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: Self.book)
        let store = AssetStore(service: service)
        await store.loadIfNeeded()
        return store
    }

    @Test("A Dépense on a budget account offers debts and separated accounts, titled « Versée sur »")
    func counterpart_expense() async {
        let store = await loadedStore()
        let choices = store.accountChoices(.counterpart(kind: .expense, accountId: "courant", selectedId: nil))
        #expect(choices.own.isEmpty)
        #expect(choices.owe.map(\.id) == ["credit"])
        #expect(choices.separated.map(\.id) == ["chantier", "commun"])
        #expect(AccountSides.counterpartLabel(kind: .expense, choices: choices) == .paidInto)
    }

    @Test("An Épargne and a Revenu on a budget account offer my accounts, the separated ones last")
    func counterpart_savingAndIncome() async {
        let store = await loadedStore()
        for kind in [TransactionKind.saving, .income] {
            let choices = store.accountChoices(.counterpart(kind: kind, accountId: "courant", selectedId: nil))
            #expect(choices.own.map(\.id) == ["livret"])
            #expect(choices.owe.isEmpty)
            #expect(choices.separated.map(\.id) == ["chantier", "commun"])
        }
    }

    @Test("The picker is shown only with the flag on and a non-empty list")
    func pickerVisibility() async {
        let store = await loadedStore()
        let offered = store.accountChoices(.counterpart(kind: .saving, accountId: "courant", selectedId: nil))
        let none = store.accountChoices(.counterpart(kind: .income, accountId: "chantier", selectedId: nil))
        #expect(AssetPickerField.isShown(flagEnabled: true, choices: offered))
        #expect(!AssetPickerField.isShown(flagEnabled: false, choices: offered))
        #expect(!AssetPickerField.isShown(flagEnabled: true, choices: none))
    }

    @Test("The own accounts are tagged « Dans le budget » only next to separated ones")
    func inBudgetTag_onlyWithSeparatedAccounts() {
        let own = TestDataFactory.makeAsset(id: "courant")
        let separated = TestDataFactory.makeAsset(id: "chantier", separatedFromBudget: true)
        let mixed = AccountChoices(own: [own], owe: [], separated: [separated])
        let withoutSeparated = AccountChoices(own: [own], owe: [], separated: [])
        #expect(AccountChoiceSections.inBudgetTag(mixed) == AppLocale.string("Dans le budget"))
        #expect(AccountChoiceSections.inBudgetTag(withoutSeparated) == nil)
    }

    @Test("A Revenu carries no link of this kind; the others carry theirs")
    func assetLink_perKind() {
        #expect(TransactionKind.income.assetLink("a1") == nil)
        #expect(TransactionKind.saving.assetLink("a1") == "a1")
        #expect(TransactionKind.expense.assetLink("a1") == "a1")
    }

    @Test("A nature change states the link it keeps, null included; no change keeps the old contract")
    func lineAssetChange_natureChange() {
        #expect(lineAssetChange(initialKind: .expense, kind: .saving, initialAssetId: "commun", assetId: "commun")
            == .some("commun"))
        #expect(lineAssetChange(initialKind: .expense, kind: .saving, initialAssetId: "credit", assetId: nil)
            == .some(nil))
        #expect(lineAssetChange(initialKind: .expense, kind: .income, initialAssetId: "credit", assetId: "x")
            == .some(nil))
        #expect(lineAssetChange(initialKind: .expense, kind: .expense, initialAssetId: "commun", assetId: "commun")
            == nil)
        #expect(lineAssetChange(initialKind: .income, kind: .income, initialAssetId: "livret", assetId: nil) == nil)
    }

    @Test("« En faire une Dépense » shows for an Épargne without goal paid into a separated account")
    func expenseSuggestion_visibility() {
        func shown(
            _ kind: TransactionKind = .saving, goal: String? = nil, amount: Decimal? = 1500, separated: Bool = true
        ) -> Bool {
            ExpenseSuggestion.isShown(
                kind: kind, savingsGoalId: goal, amount: amount, counterpartIsSeparated: separated
            )
        }
        #expect(shown())
        #expect(!shown(goal: "g1"))
        #expect(!shown(separated: false))
        #expect(!shown(amount: 0))
        #expect(!shown(amount: nil))
        #expect(!shown(.expense))
    }

    // MARK: - Tri-state change

    @Test("Unchanged link yields no PATCH value; cleared yields explicit null; changed yields the id")
    func change_triState() {
        #expect(assetLinkChange(initial: "a1", current: "a1") == nil)
        #expect(assetLinkChange(initial: nil, current: nil) == nil)
        #expect(assetLinkChange(initial: "a1", current: nil) == .some(nil))
        #expect(assetLinkChange(initial: nil, current: "a2") == .some("a2"))
        #expect(assetLinkChange(initial: "a1", current: "a2") == .some("a2"))
    }

    // MARK: - Wire bodies

    private func json(_ value: some Encodable) throws -> [String: Any] {
        let data = try JSONEncoder().encode(value)
        return try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    @Test("A PATCH omits assetId when untouched, sends null when cleared, the id when set")
    func update_bodies() throws {
        var untouched = BudgetLineUpdate(id: "l1", name: "Renamed")
        untouched.assetId = assetLinkChange(initial: "a1", current: "a1")
        #expect(try json(untouched)["assetId"] == nil)

        var cleared = BudgetLineUpdate(id: "l1")
        cleared.assetId = assetLinkChange(initial: "a1", current: nil)
        #expect(try json(cleared)["assetId"] is NSNull)

        var changed = TemplateLineUpdate()
        changed.assetId = assetLinkChange(initial: nil, current: "a2")
        #expect(try json(changed)["assetId"] as? String == "a2")
    }

    @Test("Create bodies carry assetId only when linked")
    func create_bodies() throws {
        let plain = BudgetLineCreate(budgetId: "b", name: "n", amount: 1, kind: .saving, recurrence: .oneOff)
        #expect(try json(plain)["assetId"] == nil)
        let linked = BudgetLineCreate(
            budgetId: "b", name: "n", amount: 1, kind: .saving, recurrence: .oneOff, assetId: "a1"
        )
        #expect(try json(linked)["assetId"] as? String == "a1")

        let template = TemplateLineCreate(name: "n", amount: 1, kind: .expense, recurrence: .fixed, assetId: "a2")
        #expect(try json(template)["assetId"] as? String == "a2")
        let unlinked = TemplateLineCreate(name: "n", amount: 1, kind: .expense, recurrence: .fixed)
        #expect(try json(unlinked)["assetId"] == nil)

        let spread = BudgetLineSpreadCreate(name: "n", kind: .saving, assetId: "a1", months: [])
        #expect(try json(spread)["assetId"] as? String == "a1")
        #expect(try json(BudgetLineSpreadCreate(name: "n", kind: .saving, months: []))["assetId"] == nil)
    }

    @Test("Spread submit carries the link for Épargne and Dépense, never for Revenu")
    func spread_logic() {
        let calculator = SpreadCalculator(anchorMonth: 11, anchorYear: 2026)
        func build(_ kind: TransactionKind) -> BudgetLineSpreadCreate {
            AddBudgetLineSpreadLogic.buildCreate(
                calculator: calculator,
                input: .init(
                    name: "n", kind: kind, amount: 10, mode: .perMonth, conversion: nil,
                    spreadGroupId: "g", assetId: "a1"
                )
            )
        }
        #expect(build(.saving).assetId == "a1")
        #expect(build(.expense).assetId == "a1")
        #expect(build(.income).assetId == nil)
    }

    @Test("Propagating a template line carries the link change")
    func propagation() {
        var update = TemplateLineUpdate()
        update.assetId = .some(nil)
        #expect(EditTemplateLineSheet.propagationUpdate(id: "t", data: update).assetId == .some(nil))
        #expect(EditTemplateLineSheet.propagationUpdate(id: "t", data: TemplateLineUpdate()).assetId == nil)
    }

    // MARK: - Models

    private static let lineJSON = """
    {"id":"l1","budgetId":"b","templateLineId":null,"savingsGoalId":null,"name":"n","amount":1,
    "kind":"saving","recurrence":"one_off","isManuallyAdjusted":false,"checkedAt":null,
    "createdAt":"2026-11-01T00:00:00Z","updatedAt":"2026-11-01T00:00:00Z"%@}
    """

    private func decodeLine(extra: String) throws -> BudgetLine {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try decoder.decode(BudgetLine.self, from: Data(String(format: Self.lineJSON, extra).utf8))
    }

    @Test("A budget line decodes with and without assetId, and toggled() keeps it")
    func budgetLine_decodingAndToggle() throws {
        #expect(try decodeLine(extra: "").assetId == nil)
        let linked = try decodeLine(extra: ",\"assetId\":\"a1\"")
        #expect(linked.assetId == "a1")
        #expect(linked.toggled().assetId == "a1")
    }
}
