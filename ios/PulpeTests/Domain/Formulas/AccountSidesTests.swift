import Foundation
@testable import Pulpe
import Testing

/// PUL-389 — the twin of `shared/src/calculators/account-sides.spec.ts`: the ticket's data set,
/// plus a debt of the budget so the « owe » group is not empty.
@Suite("AccountSides")
struct AccountSidesTests {
    private static let archivedAt = Date(timeIntervalSince1970: 1_796_025_600) // 2026-11-30T08:00:00Z

    private static func account(
        _ id: String,
        _ direction: AssetDirection,
        separated: Bool,
        archivedAt: Date? = nil
    ) -> Asset {
        TestDataFactory.makeAsset(
            id: id, name: id, direction: direction, archivedAt: archivedAt, separatedFromBudget: separated
        )
    }

    private static let compteCourant = account("compte-courant", .own, separated: false)
    private static let leasing = account("leasing", .owe, separated: false)
    private static let chantierDupont = account("chantier-dupont", .own, separated: true)
    private static let cartePro = account("carte-pro", .owe, separated: true)
    private static let chantierLyon = account("chantier-lyon", .own, separated: true)
    private static let accounts = [compteCourant, chantierDupont, leasing, cartePro, chantierLyon]

    private func ids(_ accounts: [Asset]) -> [String] {
        accounts.map(\.id)
    }

    private func line(_ id: String, account: String?) -> BudgetLine {
        var line = TestDataFactory.createBudgetLine(id: id)
        line.accountId = account
        return line
    }

    private func transaction(_ id: String, account: String?, budgetLineId: String? = nil) -> Transaction {
        var transaction = TestDataFactory.createTransaction(id: id, budgetLineId: budgetLineId)
        transaction.accountId = account
        return transaction
    }

    private func templateLine(_ id: String, account: String?) -> TemplateLine {
        TemplateLine(
            id: id, templateId: "t", name: id, amount: 0, kind: .expense, recurrence: .fixed,
            description: "", createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate,
            accountId: account
        )
    }

    // MARK: - separatedAccountIds

    @Test
    func separatedAccountIds_keepsAnArchivedSeparatedAccountApart() {
        let archived = Self.account("chantier-dupont", .own, separated: true, archivedAt: Self.archivedAt)

        let separated = AccountSides.separatedAccountIds([Self.compteCourant, archived, Self.cartePro])

        #expect(separated == ["chantier-dupont", "carte-pro"])
    }

    // MARK: - accountChoices

    @Test
    func accountChoices_ca7_accountListsTheBudgetAccountsThenTheSeparatedOnes() {
        let choices = AccountSides.accountChoices(Self.accounts, request: .account(selectedId: nil))

        #expect(ids(choices.own) == ["compte-courant"])
        #expect(ids(choices.owe) == ["leasing"])
        #expect(ids(choices.separated) == ["chantier-dupont", "carte-pro", "chantier-lyon"])
    }

    @Test
    func accountChoices_ca5_defaultAccountNeverOffersASeparatedAccount() {
        let choices = AccountSides.accountChoices(Self.accounts, request: .defaultAccount)

        #expect(ids(choices.own) == ["compte-courant"])
        #expect(ids(choices.owe) == ["leasing"])
        #expect(choices.separated.isEmpty)
    }

    @Test
    func accountChoices_ca18_anArchivedAccountStaysOnlyAsTheStoredChoiceInItsGroup() {
        let accounts = [
            Self.account("compte-courant", .own, separated: false, archivedAt: Self.archivedAt),
            Self.account("chantier-dupont", .own, separated: true, archivedAt: Self.archivedAt),
            Self.cartePro,
            Self.chantierLyon,
        ]

        let fresh = AccountSides.accountChoices(accounts, request: .account(selectedId: nil))
        let stored = AccountSides.accountChoices(accounts, request: .account(selectedId: "chantier-dupont"))
        let storedBudget = AccountSides.accountChoices(accounts, request: .account(selectedId: "compte-courant"))

        #expect(ids(fresh.own).isEmpty)
        #expect(ids(fresh.separated) == ["carte-pro", "chantier-lyon"])
        #expect(ids(stored.separated) == ["chantier-dupont", "carte-pro", "chantier-lyon"])
        #expect(ids(storedBudget.own) == ["compte-courant"])
    }

    /// The ticket's data set (PUL-391), plus a separated debt, an archived separated account, a
    /// separated account in EUR and a debt of the budget, as in `account-sides.spec.ts`.
    @Test
    func accountChoices_pul391_reconcileOffersBudgetLinesAndActiveSeparatedOwnInTheBudgetCurrency() {
        let accounts = [
            Self.account("compte-pro", .own, separated: false),
            Self.account("chantier-dupont", .own, separated: true),
            Self.account("compte-commun", .own, separated: true),
            Self.account("carte-separee", .owe, separated: true),
            Self.account("chantier-archive", .own, separated: true, archivedAt: Self.archivedAt),
            TestDataFactory.makeAsset(id: "chantier-lyon", currency: .eur, separatedFromBudget: true),
            Self.account("leasing", .owe, separated: false),
        ]

        let choices = AccountSides.accountChoices(accounts, request: .reconcile(currency: .chf))

        #expect(ids(choices.own) == ["compte-pro"])
        #expect(ids(choices.owe) == ["leasing"])
        #expect(ids(choices.separated) == ["chantier-dupont", "compte-commun"])
    }

    // MARK: - isAccountOffered

    @Test
    func isAccountOffered_separatedToAccountOnly_archivedOnlyWhenStored() {
        let archived = [Self.account("chantier-dupont", .own, separated: true, archivedAt: Self.archivedAt)]

        #expect(AccountSides.isAccountOffered(
            Self.accounts, request: .account(selectedId: nil), accountId: "chantier-dupont"
        ))
        #expect(!AccountSides.isAccountOffered(Self.accounts, request: .defaultAccount, accountId: "chantier-dupont"))
        #expect(!AccountSides.isAccountOffered(
            archived, request: .account(selectedId: nil), accountId: "chantier-dupont"
        ))
        #expect(AccountSides.isAccountOffered(
            archived, request: .account(selectedId: "chantier-dupont"), accountId: "chantier-dupont"
        ))
    }

    // MARK: - movementSide

    private static let lineAccountIds: [String: String?] = [
        "carreleur": "chantier-dupont", "salaire": "compte-courant", "libre": nil,
    ]

    private func side(_ accountId: String?, budgetLineId: String? = nil) -> AccountSide {
        AccountSides.movementSide(
            accountId: accountId,
            budgetLineId: budgetLineId,
            separatedIds: AccountSides.separatedAccountIds(Self.accounts),
            lineAccountIds: Self.lineAccountIds
        )
    }

    @Test
    func movementSide_ca14_aMovementWithoutAnAccountStaysInTheBudget() {
        #expect(side(nil) == .budget)
    }

    @Test
    func movementSide_putsAMovementOnASeparatedAccountApart() {
        #expect(side("chantier-dupont") == .separated)
        #expect(side("compte-courant") == .budget)
    }

    @Test
    func movementSide_ca12_aRealFollowsTheAccountOfItsPrevision() {
        #expect(side(nil, budgetLineId: "carreleur") == .separated)
        #expect(side(nil, budgetLineId: "salaire") == .budget)
    }

    @Test
    func movementSide_aRealWhosePrevisionIsGoneTakesItsOwnAccount() {
        #expect(side("chantier-dupont", budgetLineId: "removed") == .separated)
        #expect(side("compte-courant", budgetLineId: "removed") == .budget)
    }

    @Test
    func movementSide_aRealWhosePrevisionIsKnownFollowsThePrevisionNotItsOwnAccount() {
        #expect(side("chantier-dupont", budgetLineId: "salaire") == .budget)
        #expect(side("compte-courant", budgetLineId: "carreleur") == .separated)
    }

    @Test
    func movementSide_aRealAttachedToAPrevisionWithoutAccountStaysInTheBudgetEvenWithASeparatedAccount() {
        #expect(side("chantier-dupont", budgetLineId: "libre") == .budget)
    }

    // MARK: - splitBySide

    @Test
    func splitBySide_ca11_givesEachSeparatedAccountItsMovementsRealsWithTheirPrevision() {
        let salaire = line("salaire", account: "compte-courant")
        let carreleur = line("carreleur", account: "chantier-dupont")
        let carreleurReal = transaction("carreleur-real", account: nil, budgetLineId: "carreleur")
        let menuisier = transaction("menuisier", account: "chantier-dupont")
        let courses = transaction("courses", account: nil)

        let (budget, separated) = AccountSides.splitBySide(
            budgetLines: [salaire, carreleur],
            transactions: [carreleurReal, menuisier, courses],
            separatedIds: AccountSides.separatedAccountIds(Self.accounts)
        )

        #expect(budget == SideMovements(budgetLines: [salaire], transactions: [courses]))
        #expect(Array(separated.keys) == ["chantier-dupont"])
        #expect(separated["chantier-dupont"] == SideMovements(
            budgetLines: [carreleur], transactions: [carreleurReal, menuisier]
        ))
    }

    @Test
    func splitBySide_ca21_splitsTemplateLinesTheSameWay() {
        let salaire = templateLine("salaire", account: "compte-courant")
        let assurance = templateLine("assurance", account: "chantier-dupont")

        let (budget, separated) = AccountSides.splitBySide(
            budgetLines: [salaire, assurance],
            transactions: [Transaction](),
            separatedIds: AccountSides.separatedAccountIds(Self.accounts)
        )

        #expect(budget.budgetLines == [salaire])
        #expect(separated["chantier-dupont"]?.budgetLines == [assurance])
    }

    @Test
    func splitBySide_aRealAttachedToAPrevisionWithoutAccountStaysInTheBudgetEvenWithASeparatedAccount() {
        let libre = line("libre", account: nil)
        let libreReal = transaction("libre-real", account: "chantier-dupont", budgetLineId: "libre")

        let (budget, separated) = AccountSides.splitBySide(
            budgetLines: [libre],
            transactions: [libreReal],
            separatedIds: AccountSides.separatedAccountIds(Self.accounts)
        )

        #expect(budget == SideMovements(budgetLines: [libre], transactions: [libreReal]))
        #expect(separated.isEmpty)
    }

    @Test
    func splitBySide_returnsTheListsUnchangedWithoutASeparatedAccount() {
        let lines = [line("carreleur", account: "chantier-dupont"), line("salaire", account: "compte-courant")]
        let transactions = [
            transaction("menuisier", account: "chantier-dupont"),
            transaction("carreleur-real", account: nil, budgetLineId: "carreleur"),
            transaction("courses", account: nil),
        ]

        let (budget, separated) = AccountSides.splitBySide(
            budgetLines: lines,
            transactions: transactions,
            separatedIds: AccountSides.separatedAccountIds([Self.compteCourant, Self.leasing])
        )

        #expect(budget == SideMovements(budgetLines: lines, transactions: transactions))
        #expect(separated.isEmpty)
    }

    // MARK: - « Son argent est sur » (PUL-388)

    private static func holder(
        _ id: String,
        _ direction: AssetDirection,
        separated: Bool,
        currency: SupportedCurrency = .chf,
        archivedAt: Date? = nil,
        holdingAccountId: String? = nil
    ) -> Asset {
        TestDataFactory.makeAsset(
            id: id, name: id, currency: currency, direction: direction, archivedAt: archivedAt,
            separatedFromBudget: separated, holdingAccountId: holdingAccountId
        )
    }

    private static let comptePro = holder("compte-pro", .own, separated: false)
    private static let revolut = holder("revolut", .own, separated: false)
    private static let livretEur = holder("livret-eur", .own, separated: false, currency: .eur)
    private static let carte = holder("carte", .owe, separated: false)
    private static let ancien = holder("ancien-compte", .own, separated: false, archivedAt: archivedAt)
    private static let chantier = holder("chantier-dupont", .own, separated: true, holdingAccountId: "compte-pro")
    private static let commun = holder("compte-commun", .own, separated: true)
    private static let holdingBook = [comptePro, revolut, livretEur, carte, ancien, chantier, commun]

    private func holders(
        accountId: String? = nil, currency: SupportedCurrency = .chf, selectedId: String? = nil
    ) -> AccountChoices {
        AccountSides.accountChoices(
            Self.holdingBook,
            request: .holdingAccount(accountId: accountId, currency: currency, selectedId: selectedId)
        )
    }

    @Test
    func holdingAccount_listsTheBudgetOwnAccountsInTheCurrency() {
        let choices = holders(accountId: "chantier-dupont")

        #expect(ids(choices.own) == ["compte-pro", "revolut"])
        #expect(choices.owe.isEmpty)
        #expect(choices.separated.isEmpty)
        #expect(ids(holders(accountId: "chantier-dupont", currency: .eur).own) == ["livret-eur"])
    }

    @Test
    func holdingAccount_neverOffersTheAccountItself() {
        #expect(ids(holders(accountId: "compte-pro").own) == ["revolut"])
    }

    @Test
    func holdingAccount_atTheCreationListsTheSameAccounts() {
        #expect(ids(holders().own) == ["compte-pro", "revolut"])
    }

    @Test
    func holdingAccount_addsAnArchivedAccountOnlyWhenItIsTheChosenOne() {
        #expect(ids(holders(accountId: "chantier-dupont", selectedId: "ancien-compte").own)
            == ["compte-pro", "revolut", "ancien-compte"])
    }

    @Test
    func accountsHeldOn_theSeparatedAccountsWhoseMoneyIsOnTheHolder() {
        #expect(ids(AccountSides.accountsHeldOn(Self.holdingBook, holdingIds: ["compte-pro"])) == ["chantier-dupont"])
        #expect(AccountSides.accountsHeldOn(Self.holdingBook, holdingIds: ["revolut"]).isEmpty)
    }

    @Test
    func accountsHeldOn_ignoresAnArchivedAccountAndOneBackInTheBudget() {
        let archived = Self.holder(
            "chantier-dupont", .own, separated: true, archivedAt: Self.archivedAt, holdingAccountId: "compte-pro"
        )
        let backInBudget = Self.holder(
            "chantier-dupont", .own, separated: false, holdingAccountId: "compte-pro"
        )

        #expect(AccountSides.accountsHeldOn([archived], holdingIds: ["compte-pro"]).isEmpty)
        #expect(AccountSides.accountsHeldOn([backInBudget], holdingIds: ["compte-pro"]).isEmpty)
    }
}
