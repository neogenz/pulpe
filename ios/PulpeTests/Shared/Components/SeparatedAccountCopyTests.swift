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

    // MARK: - PUL-396: directional account labels, hors-budget copy & free assetId link rules

    @Test("PUL-396: AccountPickerField uses directional labels per movement kind")
    func directionalAccountLabels() {
        #expect(AccountPickerField.label(for: .expense, language: .fr) == "Payé depuis")
        #expect(AccountPickerField.label(for: .saving, language: .fr) == "Pris sur")
        #expect(AccountPickerField.label(for: .income, language: .fr) == "Reçu sur")
        #expect(AccountPickerField.label(for: .expense, language: .en) == "Paid from")
        #expect(AccountPickerField.label(for: .saving, language: .en) == "Taken from")
        #expect(AccountPickerField.label(for: .income, language: .en) == "Received on")
    }

    @Test("PUL-396: separatedAccountNote differentiates income from expense/saving")
    func separatedAccountNoteCopy() {
        let expenseNote = MovementImpact.separatedAccountNote(
            accountName: "3ème pilier", kind: .expense, language: .fr
        )
        let incomeNote = MovementImpact.separatedAccountNote(
            accountName: "3ème pilier", kind: .income, language: .fr
        )
        #expect(expenseNote == "3ème pilier est séparé de ton budget — ce mouvement reste hors budget.")
        #expect(incomeNote.contains("3ème pilier est séparé de ton budget"))
        #expect(incomeNote.contains("Versée sur"))
    }

    @Test("PUL-396: AccountLink free assetId creation and update rules")
    func accountLinkAssetRules() {
        #expect(AccountLink.onCreateAsset(lineId: nil, kind: .saving, asset: "a1", flagEnabled: true) == "a1")
        #expect(AccountLink.onCreateAsset(lineId: nil, kind: .income, asset: "a1", flagEnabled: true) == nil)
        #expect(AccountLink.onCreateAsset(lineId: "line-1", kind: .saving, asset: "a1", flagEnabled: true) == nil)
        #expect(AccountLink.onCreateAsset(lineId: nil, kind: .saving, asset: "a1", flagEnabled: false) == nil)

        // Editable on free movement (including linked income), omitted on allocated or goal withdrawal
        #expect(AccountLink.onUpdateAsset(
            lineId: nil, sourceSavingsGoalId: nil, from: (kind: .saving, assetId: "a1"),
            to: (kind: .saving, assetId: nil), flagEnabled: true
        ) == .some(nil))
        #expect(AccountLink.onUpdateAsset(
            lineId: nil, sourceSavingsGoalId: nil, from: (kind: .saving, assetId: "a1"),
            to: (kind: .saving, assetId: "a1"), flagEnabled: true
        ) == nil)
        #expect(AccountLink.onUpdateAsset(
            lineId: nil, sourceSavingsGoalId: "goal-1", from: (kind: .income, assetId: nil),
            to: (kind: .income, assetId: "a1"), flagEnabled: true
        ) == nil)
        #expect(AccountLink.onUpdateAsset(
            lineId: "line-1", sourceSavingsGoalId: nil, from: (kind: .saving, assetId: nil),
            to: (kind: .saving, assetId: "a1"), flagEnabled: true
        ) == nil)
    }

    @Test("PUL-396: a change of nature always states the kept counterpart, the server clears an unstated one")
    func accountLinkAssetOnKindChange() {
        // Épargne → Dépense keeping 3ème pilier: stated even though it did not move.
        #expect(AccountLink.onUpdateAsset(
            lineId: nil, sourceSavingsGoalId: nil, from: (kind: .saving, assetId: "pilier"),
            to: (kind: .expense, assetId: "pilier"), flagEnabled: true
        ) == .some("pilier"))
        // No counterpart before or after: an explicit null on a free movement.
        #expect(AccountLink.onUpdateAsset(
            lineId: nil, sourceSavingsGoalId: nil, from: (kind: .expense, assetId: nil),
            to: (kind: .income, assetId: nil), flagEnabled: true
        ) == .some(nil))
        // Where the field does not apply, nothing is sent, nature change or not.
        #expect(AccountLink.onUpdateAsset(
            lineId: "line-1", sourceSavingsGoalId: nil, from: (kind: .saving, assetId: "pilier"),
            to: (kind: .expense, assetId: "pilier"), flagEnabled: true
        ) == nil)
        #expect(AccountLink.onUpdateAsset(
            lineId: nil, sourceSavingsGoalId: "goal-1", from: (kind: .income, assetId: nil),
            to: (kind: .expense, assetId: nil), flagEnabled: true
        ) == nil)
        #expect(AccountLink.onUpdateAsset(
            lineId: nil, sourceSavingsGoalId: nil, from: (kind: .saving, assetId: "pilier"),
            to: (kind: .expense, assetId: "pilier"), flagEnabled: false
        ) == nil)
    }

    @Test("PUL-396: createCrossSideTransfer creates transaction, refetches net worth and notifies budget mutation")
    func assetStoreCrossSideTransferNotifiesBudgetMutation() async throws {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(id: "courant", name: "Compte courant", latestValue: 5000),
            TestDataFactory.makeAsset(id: "pilier", name: "3ème pilier", latestValue: 20000, separatedFromBudget: true),
        ])
        let created = TestDataFactory.createTransaction(
            id: "tx-1", name: "Virement vers 3ème pilier", amount: 4500, kind: .saving,
            accountId: "courant", assetId: "pilier"
        )
        nonisolated(unsafe) var captured: TransactionCreate?
        let store = AssetStore(service: service, createTransaction: { body in
            captured = body
            return created
        })
        var didNotify = false
        store.onBudgetDataMutation = { didNotify = true }

        let request = TransactionCreate(
            budgetId: "budget-nov", name: "Virement vers 3ème pilier", amount: 4500, kind: .saving,
            transactionDate: TestDataFactory.fixedDate, checkedAt: TestDataFactory.fixedDate,
            accountId: .some("courant"), assetId: "pilier"
        )
        try await store.createCrossSideTransfer(request)

        #expect(captured?.assetId == "pilier")
        #expect(captured?.accountId == .some("courant"))
        #expect(didNotify)
        #expect(store.budgetMutationVersion == 1)
        #expect(store.hasLoadedOnce)
    }
}
