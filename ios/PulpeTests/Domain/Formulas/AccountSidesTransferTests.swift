import Foundation
@testable import Pulpe
import Testing

/// PUL-393 — the twin of `shared/src/calculators/account-sides-transfer.spec.ts`.
@Suite("AccountSides, transfer lists")
struct AccountSidesTransferTests {
    private static let archivedAt = Date(timeIntervalSince1970: 1_796_025_600) // 2026-11-30T08:00:00Z

    private static func account(
        _ id: String,
        _ direction: AssetDirection,
        separated: Bool,
        currency: SupportedCurrency = .chf,
        archivedAt: Date? = nil
    ) -> Asset {
        TestDataFactory.makeAsset(
            id: id, name: id, currency: currency, direction: direction, archivedAt: archivedAt,
            separatedFromBudget: separated
        )
    }

    private static let courant = account("compte-courant", .own, separated: false)
    private static let revolut = account("revolut", .own, separated: false)
    private static let dupont = account("chantier-dupont", .own, separated: true)
    private static let martin = account("chantier-martin", .own, separated: true)
    private static let lyon = account("chantier-lyon", .own, separated: true, currency: .eur)
    private static let credit = account("credit-auto", .owe, separated: false)
    private static let ancien = account("ancien", .own, separated: false, archivedAt: archivedAt)
    private static let book = [courant, revolut, dupont, martin, lyon, credit, ancien]

    private func ids(_ accounts: [Asset]) -> [String] {
        accounts.map(\.id)
    }

    private func without(_ removed: Asset...) -> [Asset] {
        Self.book.filter { account in !removed.contains { $0.id == account.id } }
    }

    private func separatedRevolut() -> [Asset] {
        Self.book.map { $0.id == "revolut" ? Self.account("revolut", .own, separated: true) : $0 }
    }

    private func transferTo(
        from: String?,
        selected: String? = nil,
        allowCrossSide: Bool = false,
        in accounts: [Asset] = AccountSidesTransferTests.book
    ) -> AccountChoices {
        AccountSides.accountChoices(
            accounts,
            request: .transferTo(fromId: from, selectedId: selected, allowCrossSide: allowCrossSide)
        )
    }

    private func isOffered(_ accounts: [Asset], from: String, selected: String) -> Bool {
        AccountSides.isAccountOffered(
            accounts, request: .transferTo(fromId: from, selectedId: selected), accountId: selected
        )
    }

    // MARK: - offersTransfer

    @Test
    func ca1_ca7_offeredOnAnActiveOwnWithAnotherActiveOwnInItsCurrency() {
        let offered = Self.book.filter { AccountSides.offersTransfer(Self.book, accountId: $0.id) }

        #expect(ids(offered) == ["compte-courant", "revolut", "chantier-dupont", "chantier-martin"])
    }

    @Test
    func ca5_eitherSideCounts() {
        let accounts = without(Self.revolut, Self.martin)

        #expect(AccountSides.offersTransfer(accounts, accountId: "compte-courant"))
        #expect(AccountSides.offersTransfer(accounts, accountId: "chantier-dupont"))
    }

    // MARK: - transferFrom

    @Test
    func transferFrom_listsEveryActiveOwnAndNoDebt() {
        let choices = AccountSides.accountChoices(Self.book, request: .transferFrom(selectedId: nil))

        #expect(ids(choices.own) == ["compte-courant", "revolut"])
        #expect(ids(choices.separated) == ["chantier-dupont", "chantier-martin", "chantier-lyon"])
        #expect(choices.owe.isEmpty)
    }

    @Test
    func transferFrom_keepsAnArchivedStoredChoiceInItsGroup() {
        let choices = AccountSides.accountChoices(Self.book, request: .transferFrom(selectedId: "ancien"))

        #expect(ids(choices.own) == ["compte-courant", "revolut", "ancien"])
    }

    // MARK: - transferTo

    @Test
    func ca4_fromTheBudgetListsTheBudgetAccountsOfItsCurrencyOnly() {
        let choices = transferTo(from: "compte-courant")

        #expect(ids(choices.own) == ["revolut"])
        #expect(choices.separated.isEmpty)
        #expect(AccountSides.transferToHint(Self.book, fromId: "compte-courant") == .separatedNotOffered)
    }

    @Test
    func ca5_withNoOtherBudgetAccountNothingIsOffered() {
        let accounts = without(Self.revolut)
        let choices = transferTo(from: "compte-courant", in: accounts)

        #expect(choices == AccountChoices(own: [], owe: [], separated: []))
        #expect(AccountSides.transferToHint(accounts, fromId: "compte-courant") == .separatedNotOffered)
    }

    @Test
    func ca6_fromASeparatedAccountListsTheOtherSeparatedOnes() {
        let choices = transferTo(from: "chantier-dupont")

        #expect(ids(choices.separated) == ["chantier-martin"])
        #expect(choices.own.isEmpty)
        #expect(AccountSides.transferToHint(Self.book, fromId: "chantier-dupont") == .budgetNotOffered)
    }

    @Test
    func ca7_neverCrossesCurrencies() {
        let fromLyon = transferTo(from: "chantier-lyon")

        #expect(fromLyon.own.isEmpty && fromLyon.separated.isEmpty)
        #expect(AccountSides.transferToHint(Self.book, fromId: "chantier-lyon") == .noOtherInCurrency(.eur))
        for fromId in ["compte-courant", "chantier-dupont"] {
            let choices = transferTo(from: fromId)
            #expect(!ids(choices.own + choices.separated).contains("chantier-lyon"))
        }
    }

    @Test
    func transferTo_offersNothingWithoutAFrom() {
        let choices = transferTo(from: nil)

        #expect(choices.own.isEmpty && choices.separated.isEmpty)
        #expect(AccountSides.transferToHint(Self.book, fromId: nil) == nil)
    }

    @Test
    func transferTo_keepsTheStoredChoiceButNeverAnotherCurrencyOrFrom() {
        #expect(isOffered(separatedRevolut(), from: "compte-courant", selected: "revolut"))
        #expect(isOffered(Self.book, from: "compte-courant", selected: "ancien"))
        #expect(!isOffered(Self.book, from: "compte-courant", selected: "chantier-lyon"))
        #expect(!isOffered(Self.book, from: "compte-courant", selected: "compte-courant"))
    }

    @Test
    func pul396_allowCrossSideOffersActiveOwnAccountsOfSameCurrencyOnBothSides() {
        let fromBudget = transferTo(from: "compte-courant", allowCrossSide: true)
        #expect(ids(fromBudget.own) == ["revolut"])
        #expect(fromBudget.owe.isEmpty)
        #expect(ids(fromBudget.separated) == ["chantier-dupont", "chantier-martin"])
        #expect(AccountSides.transferToHint(Self.book, fromId: "compte-courant", allowCrossSide: true) == nil)

        let fromSeparated = transferTo(from: "chantier-dupont", allowCrossSide: true)
        #expect(ids(fromSeparated.own) == ["compte-courant", "revolut"])
        #expect(fromSeparated.owe.isEmpty)
        #expect(ids(fromSeparated.separated) == ["chantier-martin"])
        #expect(AccountSides.transferToHint(Self.book, fromId: "chantier-dupont", allowCrossSide: true) == nil)

        #expect(
            AccountSides.transferToHint(Self.book, fromId: "chantier-lyon", allowCrossSide: true)
                == .noOtherInCurrency(.eur)
        )
    }

    @Test
    func pul396_allowCrossSideKeepsCrossSideDestinationAndSwapsAcrossSides() {
        let keptCross = AccountSides.keptTransferTo(
            Self.book, fromId: "chantier-dupont", toId: "compte-courant",
            previousFromId: "compte-courant", storedFromId: nil, storedToId: nil,
            allowCrossSide: true
        )
        #expect(keptCross == "compte-courant")

        let swappedCross = AccountSides.keptTransferTo(
            Self.book, fromId: "chantier-dupont", toId: "chantier-dupont",
            previousFromId: "compte-courant", storedFromId: nil, storedToId: nil,
            allowCrossSide: true
        )
        #expect(swappedCross == "compte-courant")

        #expect(AccountSides.isCrossSideTransfer(Self.book, fromId: "compte-courant", toId: "chantier-dupont"))
        #expect(!AccountSides.isCrossSideTransfer(Self.book, fromId: "compte-courant", toId: "revolut"))
        #expect(!AccountSides.isCrossSideTransfer(Self.book, fromId: "chantier-dupont", toId: "chantier-martin"))
        #expect(!AccountSides.isCrossSideTransfer(Self.book, fromId: "compte-courant", toId: nil))
    }

    // MARK: - keptTransferTo

    private func kept(
        from: String?,
        to: String?,
        previous: String? = nil,
        stored: (from: String?, to: String?)? = nil,
        in accounts: [Asset] = AccountSidesTransferTests.book
    ) -> String? {
        AccountSides.keptTransferTo(
            accounts, fromId: from, toId: to, previousFromId: previous,
            storedFromId: stored?.from, storedToId: stored?.to
        )
    }

    @Test
    func ca2_theOnlyAccountOfferedIsPrefilled() {
        #expect(kept(from: "compte-courant", to: nil) == "revolut")
    }

    @Test
    func ca4_choosingTheToAsFromSwapsTheTwo() {
        #expect(kept(from: "revolut", to: "revolut", previous: "compte-courant") == "compte-courant")
    }

    @Test
    func ca4_theSwapPicksThePreviousFromEvenWhenOtherAccountsAreOffered() {
        let accounts = Self.book + [Self.account("livret", .own, separated: false)]

        #expect(kept(from: "revolut", to: "revolut", previous: "compte-courant", in: accounts) == "compte-courant")
    }

    @Test
    func keepsNothingAcrossTheSidesAndNothingWhenNoAccountIsOffered() {
        #expect(kept(from: "chantier-dupont", to: "revolut") == "chantier-martin")
        #expect(kept(from: "chantier-lyon", to: "revolut") == nil)
    }

    @Test
    func ca8_theStoredToCountsOnlyWhileFromIsTheStoredOne() {
        let stored = (from: "compte-courant" as String?, to: "revolut" as String?)

        #expect(kept(from: "compte-courant", to: "revolut", stored: stored, in: separatedRevolut()) == "revolut")
        #expect(kept(from: "chantier-dupont", to: "revolut", stored: stored) == "chantier-martin")
    }

    // MARK: - creationSource

    private func creationSource(
        currency: SupportedCurrency = .chf,
        direction: AssetDirection = .own,
        separated: Bool = true,
        value: Decimal = 3000
    ) -> AccountChoices {
        AccountSides.accountChoices(
            Self.book,
            request: .creationSource(currency: currency, direction: direction, separated: separated, value: value)
        )
    }

    @Test
    func ca13_aSeparatedOwnAccountWithMoneyListsTheActiveBudgetAccountsOfItsCurrency() {
        let choices = creationSource()

        #expect(ids(choices.own) == ["compte-courant", "revolut"])
        #expect(choices.owe.isEmpty && choices.separated.isEmpty)
    }

    @Test
    func ca13_offersNothingForNoMoneyADebtABudgetAccountOrAnotherCurrency() {
        let empty = AccountChoices(own: [], owe: [], separated: [])

        #expect(creationSource(value: 0) == empty)
        #expect(creationSource(value: -50) == empty)
        #expect(creationSource(direction: .owe) == empty)
        #expect(creationSource(separated: false) == empty)
        #expect(creationSource(currency: .eur) == empty)
    }

    // MARK: - offersBudgetFunding (PUL-388)

    private func offers(
        _ fundedFromAssetId: String?, currency: SupportedCurrency = .chf, baseCurrency: SupportedCurrency = .chf
    ) -> Bool {
        AccountSides.offersBudgetFunding(
            fundedFromAssetId: fundedFromAssetId, currency: currency, baseCurrency: baseCurrency
        )
    }

    @Test
    func offersBudgetFunding_asksForAFundedAccountInTheBudgetCurrency() {
        #expect(offers("compte-courant"))
    }

    @Test
    func offersBudgetFunding_neverAsksWithoutASourceAccount() {
        #expect(!offers(nil))
    }

    @Test
    func offersBudgetFunding_neverAsksForAnAccountInAnotherCurrencyThanTheBudget() {
        #expect(!offers("compte-courant", currency: .eur))
    }

    // MARK: - nameStartsWithVowel

    @Test(arguments: [
        ("Épargne", true), ("Écureuil", true), ("Île", true), ("Œuvre", true),
        ("Revolut", false), ("Yuh", false), ("", false),
    ])
    func nameStartsWithVowel_elidesBeforeAVowelAccentedOrNotNeverBeforeY(name: String, expected: Bool) {
        #expect(AccountSides.nameStartsWithVowel(name) == expected)
    }
}
