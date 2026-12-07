import Foundation
@testable import Pulpe
import Testing

/// « Son argent est sur » and « Cet argent compte-t-il déjà dans ton budget ? » on a creation (PUL-393).
struct AssetFormDraftFundingTests {
    private let book = TransferFixtures.book + [pro]
    private static let pro = TransferFixtures.account("pro", "Compte pro", latestValue: 5000)

    private func separated(_ amount: Decimal = 3000) -> AssetFormDraft {
        var draft = AssetFormDraft(currency: .chf)
        draft.name = "Chantier Martin"
        draft.category = .existing(id: "c1")
        draft.amount = amount
        draft.countsInBudget = false
        return draft
    }

    private func payload(_ draft: AssetFormDraft) -> AssetCreate {
        draft.createPayload(categoryId: "c1", accounts: book, baseCurrency: .chf)
    }

    private func json(_ create: AssetCreate) throws -> String {
        try String(data: JSONEncoder().encode(create), encoding: .utf8) ?? ""
    }

    @Test("Chantier Dupont created on Compte pro without origin sends the link alone")
    func holdingAccount_withoutOrigin() throws {
        var draft = separated(20000)
        draft.holdingAccountId = "pro"
        let body = try json(payload(draft))

        #expect(body.contains(#""holdingAccountId":"pro""#))
        #expect(!body.contains("fundedFromAssetId") && !body.contains("fundedFromBudget"))
    }

    @Test("the origin proposes its account, a later pick wins, a debt or an account in the budget sends none")
    func holdingAccount_followsTheOrigin() {
        var draft = separated()
        draft.fundedFromAssetId = "compte-courant"
        #expect(draft.holdingAccountId == "compte-courant")
        #expect(payload(draft).holdingAccountId == "compte-courant")

        draft.holdingAccountId = "pro"
        #expect(payload(draft).holdingAccountId == "pro")

        var debt = draft
        debt.direction = .owe
        var inBudget = draft
        inBudget.countsInBudget = true
        #expect(payload(debt).holdingAccountId == nil)
        #expect(payload(inBudget).holdingAccountId == nil)
    }

    @Test("Chantier Martin 3 000 from Compte courant asks, has no answer, blocks « Ajouter », says what « Oui » does")
    func question_shownWithoutAnAnswer() {
        var draft = separated()
        #expect(!draft.showsBudgetFunding(accounts: book, baseCurrency: .chf))
        draft.fundedFromAssetId = "compte-courant"

        #expect(draft.showsBudgetFunding(accounts: book, baseCurrency: .chf))
        #expect(draft.fundedFromBudget == nil)
        #expect(draft.needsBudgetFundingAnswer(accounts: book, baseCurrency: .chf))
        #expect(draft.budgetFundingEffect(accounts: book, baseCurrency: .chf)
            == "Je le note en Dépense ce mois-ci : ton disponible baisse de \(Decimal(3000).asAmount(for: .chf)).")
        draft.amount = 3500
        #expect(draft.budgetFundingEffect(accounts: book, baseCurrency: .chf)?
            .contains(Decimal(3500).asAmount(for: .chf)) == true)
    }

    @Test("Amounts hidden: « Oui » still says what it does, without the figure")
    func effect_hidesOnlyTheFigure() throws {
        var draft = separated()
        draft.fundedFromAssetId = "compte-courant"

        let effect = try #require(draft.budgetFundingEffect(accounts: book, baseCurrency: .chf, amountsHidden: true))

        #expect(effect.contains("Dépense"))
        #expect(effect.contains("Montant masqué"))
        #expect(!effect.contains(Decimal(3000).asAmount(for: .chf)))
    }

    @Test("« Oui » and « Non » are sent as asked, and nothing without the question")
    func answer_isSentOnlyWhenAsked() throws {
        var draft = separated()
        draft.fundedFromAssetId = "compte-courant"
        draft.fundedFromBudget = true
        let yes = try json(payload(draft))
        #expect(yes.contains(#""fundedFromBudget":true"#) && yes.contains(#""holdingAccountId":"compte-courant""#))

        draft.fundedFromBudget = false
        #expect(try json(payload(draft)).contains(#""fundedFromBudget":false"#))
        #expect(!draft.needsBudgetFundingAnswer(accounts: book, baseCurrency: .chf))

        draft.fundedFromAssetId = nil
        #expect(!(try json(payload(draft))).contains("fundedFromBudget"))
    }

    @Test("a new origin clears the answer; no origin again asks nothing and keeps the link")
    func originChange_clearsTheAnswer() {
        var draft = separated()
        draft.fundedFromAssetId = "compte-courant"
        draft.fundedFromBudget = true

        draft.fundedFromAssetId = "revolut"
        #expect(draft.fundedFromBudget == nil)
        #expect(draft.needsBudgetFundingAnswer(accounts: book, baseCurrency: .chf))
        #expect(draft.holdingAccountId == "revolut")

        draft.fundedFromAssetId = nil
        #expect(!draft.needsBudgetFundingAnswer(accounts: book, baseCurrency: .chf))
        #expect(draft.holdingAccountId == "revolut")
        #expect(payload(draft).fundedFromBudget == nil)
    }

    @Test("no question in euros, for a debt, an account counted in the budget, or an edit")
    func question_absent() {
        var euro = separated()
        euro.currency = .eur
        euro.fundedFromAssetId = "livret-eur"
        let eurBook = book + [TransferFixtures.account("livret-eur", "Livret EUR", currency: .eur, latestValue: 9000)]
        var debt = separated()
        debt.direction = .owe
        debt.fundedFromAssetId = "compte-courant"
        var inBudget = separated()
        inBudget.fundedFromAssetId = "compte-courant"
        inBudget.countsInBudget = true

        #expect(!euro.showsBudgetFunding(accounts: eurBook, baseCurrency: .chf))
        #expect(!debt.showsBudgetFunding(accounts: book, baseCurrency: .chf))
        #expect(!inBudget.showsBudgetFunding(accounts: book, baseCurrency: .chf))
        #expect(!AssetFormDraft(asset: TransferFixtures.martin).showsCreationSource(isEditing: true, accounts: book))
    }
}
