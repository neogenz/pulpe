import Foundation
@testable import Pulpe
import Testing

/// PUL-389: the smaller proofs around the separated accounts, apart from the effect figures.
@MainActor
struct SeparatedAccountCopyTests {
    // MARK: - CA29 overrun

    @Test("CA29: an overrun of a separated prévision says where the surplus goes")
    func overrunSentence() {
        #expect(
            BudgetLineHeroCard.separatedOverrunSentence(over: "500.00", account: "Chantier Dupont")
                == "Ces 500.00 sortent de Chantier Dupont."
        )
    }

    @Test("CA29: the movement sheet names the separated account the Carreleur surplus leaves")
    func movementSheetOverrunSentence() {
        #expect(
            MovementSheet.separatedOverrunSentence(line: "Carreleur", account: "Chantier Dupont")
                == "Carreleur est dépassée : le surplus sort de Chantier Dupont."
        )
    }

    // MARK: - CA29 template propagation

    private static func monthLine(manuallyAdjusted: Bool = false) -> BudgetLine {
        BudgetLine(
            id: "assurance", budgetId: "test-budget-1", templateLineId: "tpl-assurance", savingsGoalId: nil,
            name: "Assurance", amount: 200, kind: .expense, recurrence: .fixed,
            isManuallyAdjusted: manuallyAdjusted, checkedAt: nil, createdAt: TestDataFactory.fixedDate,
            updatedAt: TestDataFactory.fixedDate, accountId: "chantier"
        )
    }

    @Test("CA29: the month's line made from a model line is searched on both sides of the budget")
    func monthLineSearchesBothSides() {
        let section = SeparatedAccountMovements(
            accountId: "chantier", accountName: "Chantier Dupont",
            budgetLines: [Self.monthLine()], transactions: []
        )
        let found = TemplateLinePropagation.monthLine(of: "tpl-assurance", lines: [], sections: [section])
        #expect(found?.id == "assurance")
        #expect(TemplateLinePropagation.monthLine(of: "tpl-other", lines: [], sections: [section]) == nil)
    }

    @Test("CA29: updating a separated model line announces the verdict then its account")
    func propagationNamesTheAccount() async {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(
                id: "chantier", name: "Chantier Dupont", latestValue: 20000, separatedFromBudget: true
            ),
        ])
        let store = AssetStore(service: service)
        await store.forceRefresh()
        let line = Self.monthLine()
        var base = MonthLedger(lines: [], transactions: [], rollover: 0)
        base.sides.lines = [line]
        base.sides.separatedIds = ["chantier"]

        let propagation = TemplateLinePropagation.make(
            monthLine: line, monthName: "novembre", ledger: store.informing(base, flagEnabled: true),
            budgetCount: 1,
            edit: .init(name: "Assurance", amount: 300, kind: .expense, accountId: "chantier", assetId: nil)
        )
        let flagOff = TemplateLinePropagation.make(
            monthLine: line, monthName: "novembre", ledger: store.informing(base, flagEnabled: false),
            budgetCount: 1,
            edit: .init(name: "Assurance", amount: 300, kind: .expense, accountId: "chantier", assetId: nil)
        )

        #expect(propagation.bothDetail(currency: .chf).contains("Ton disponible ne bouge pas"))
        #expect(propagation.bothDetail(currency: .chf).contains("Chantier Dupont :"))
        #expect(!flagOff.bothDetail(currency: .chf).contains("Chantier Dupont"))
    }

    @Test("CA29: a checked model line moved onto a separated account announces that account")
    func propagationAnnouncesTheNewCounterpart() async {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(
                id: "commun", name: "Compte commun", latestValue: 1600, separatedFromBudget: true
            ),
        ])
        let store = AssetStore(service: service)
        await store.forceRefresh()
        let line = TestDataFactory.createBudgetLine(
            id: "ta-part", name: "Ta part", amount: 1500, kind: .saving, isChecked: true
        )
        var base = MonthLedger(lines: [line], transactions: [], rollover: 0)
        base.sides.separatedIds = ["commun"]

        let propagation = TemplateLinePropagation.make(
            monthLine: line, monthName: "novembre", ledger: store.informing(base, flagEnabled: true),
            budgetCount: 1, edit: .init(name: "Ta part", amount: 1500, kind: .saving, accountId: nil, assetId: "commun")
        )

        #expect(propagation.bothDetail(currency: .chf).contains("Compte commun : "))
    }

    // MARK: - Default account

    @Test("With every account separated the default account reads « Aucun », even from a stale setting")
    func defaultAccountAllSeparated() async {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(id: "chantier", name: "Chantier Dupont", separatedFromBudget: true),
            TestDataFactory.makeAsset(id: "carte", name: "Carte pro", separatedFromBudget: true),
        ])
        let store = AssetStore(service: service)
        await store.forceRefresh()

        #expect(store.offeredDefaultAccountId("chantier") == nil)
        #expect(store.offeredDefaultAccountId(nil) == nil)
    }

    @Test("A budget account stays the default account")
    func defaultAccountBudgetSide() async {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(id: "courant", name: "Compte courant"),
        ])
        let store = AssetStore(service: service)
        await store.forceRefresh()

        #expect(store.offeredDefaultAccountId("courant") == "courant")
    }

    // MARK: - CA24: where the block sits

    /// The block follows the « Compte » field in each of the four forms. A source-order check: no
    /// view-tree inspection exists in this project.
    @Test("CA24: the effect block comes after the « Compte » field in the four forms")
    func blockFollowsAccountField() throws {
        let root = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent().appendingPathComponent("Pulpe")
        let forms: [(file: String, block: String)] = [
            ("Shared/Components/MovementSheet/MovementSheet.swift", "impactBlock"),
            ("Features/Budgets/BudgetDetails/AddBudgetLineSheet.swift", "impactBlock"),
            ("Shared/Components/EditBudgetLineSheet.swift", "ImpactBlock("),
            ("Features/Templates/TemplateDetails/EditTemplateLineSheet.swift", "ImpactBlock("),
        ]
        for form in forms {
            let source = try String(contentsOf: root.appendingPathComponent(form.file), encoding: .utf8)
            let field = try #require(source.range(of: "AccountPickerField("), "\(form.file) has no « Compte » field")
            let block = try #require(
                source.range(of: form.block, range: field.upperBound..<source.endIndex),
                "\(form.file): no effect block after the « Compte » field"
            )
            #expect(field.lowerBound < block.lowerBound)
        }
    }
}
