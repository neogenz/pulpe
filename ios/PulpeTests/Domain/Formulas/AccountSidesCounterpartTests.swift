import Foundation
@testable import Pulpe
import Testing

/// PUL-392 — the twin of the `counterpart lists` cases of `shared/src/calculators/account-sides.spec.ts`.
@Suite("AccountSides, counterpart lists")
struct AccountSidesCounterpartTests {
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

    private func ids(_ accounts: [Asset]) -> [String] {
        accounts.map(\.id)
    }

    // MARK: - counterpart lists (PUL-392)

    private static let courant = account("compte-courant", .own, separated: false)
    private static let livret = account("livret", .own, separated: false)
    private static let chantier = account("chantier-dupont", .own, separated: true)
    private static let commun = account("compte-commun", .own, separated: true)
    private static let credit = account("credit-auto", .owe, separated: false)
    private static let pret = account("pret-dupont", .owe, separated: true)
    private static let ancien = account("ancien-commun", .own, separated: true, archivedAt: archivedAt)
    private static let book = [courant, livret, chantier, commun, credit, pret, ancien]

    private struct Lists: Equatable {
        let own: [String]
        let owe: [String]
        let separated: [String]
        let label: CounterpartLabel?
    }

    private func lists(
        _ kind: TransactionKind,
        _ accountId: String?,
        selected: String? = nil,
        in accounts: [Asset] = AccountSidesCounterpartTests.book
    ) -> Lists {
        let choices = AccountSides.accountChoices(
            accounts, request: .counterpart(kind: kind, accountId: accountId, selectedId: selected)
        )
        return Lists(
            own: ids(choices.own), owe: ids(choices.owe), separated: ids(choices.separated),
            label: AccountSides.counterpartLabel(kind: kind, choices: choices)
        )
    }

    @Test(arguments: ["compte-courant", nil] as [String?])
    func counterpart_ca1_expenseOffersDebtsAndSeparatedAccounts(accountId: String?) {
        #expect(lists(.expense, accountId) == Lists(
            own: [], owe: ["credit-auto"], separated: ["chantier-dupont", "compte-commun", "pret-dupont"],
            label: .paidInto
        ))
    }

    @Test
    func counterpart_ca2_savingAndIncomeOfferOwnAccountsButTheCompteItself() {
        let separated = ["chantier-dupont", "compte-commun"]

        #expect(lists(.saving, "compte-courant") == Lists(
            own: ["livret"], owe: [], separated: separated, label: .paidInto
        ))
        #expect(lists(.income, "livret") == Lists(
            own: ["compte-courant"], owe: [], separated: separated, label: .drawnFrom
        ))
    }

    @Test
    func counterpart_ca2_theCompteIsNotOfferedEvenWhenChosen() {
        #expect(lists(.saving, "compte-courant", selected: "compte-courant").own == ["livret"])
    }

    @Test
    func counterpart_ca2_theCounterpartIsNotOfferedAsCompte() {
        func own(_ linkedId: String?) -> [String] {
            ids(AccountSides.accountChoices(
                Self.book, request: .account(selectedId: nil, linkedId: linkedId)
            ).own)
        }

        #expect(own("compte-courant") == ["livret"])
        #expect(own(nil) == ["compte-courant", "livret"])
    }

    @Test
    func counterpart_ca3_onASeparatedAccount_expenseKeepsItsDebtsOnly() {
        #expect(lists(.expense, "chantier-dupont") == Lists(
            own: [], owe: ["credit-auto"], separated: ["pret-dupont"], label: .repaid
        ))
        for kind in [TransactionKind.saving, .income] {
            let result = lists(kind, "chantier-dupont")
            #expect([result.own, result.owe, result.separated] == [[], [], []])
        }
    }

    @Test
    func counterpart_repaysADebtWithoutAnActiveSeparatedOwnAccount() {
        #expect(lists(.expense, "compte-courant", in: [Self.courant, Self.livret, Self.credit, Self.ancien]) == Lists(
            own: [], owe: ["credit-auto"], separated: [], label: .repaid
        ))
    }

    @Test
    func counterpart_ca14_theChosenAccountStaysInTheGroupOfItsSide() {
        let backInBudget = TestDataFactory.makeAsset(
            id: "compte-commun", name: "compte-commun", separatedFromBudget: false
        )
        let book = [Self.courant, Self.livret, Self.chantier, backInBudget, Self.credit, Self.pret, Self.ancien]

        #expect(lists(.expense, "compte-courant", selected: "compte-commun", in: book) == Lists(
            own: ["compte-commun"], owe: ["credit-auto"], separated: ["chantier-dupont", "pret-dupont"],
            label: .paidInto
        ))
        #expect(lists(.expense, "compte-courant", selected: "ancien-commun").separated
            == ["chantier-dupont", "compte-commun", "pret-dupont", "ancien-commun"])
    }

    @Test
    func account_ca3_aRevenuDrawnFromAnOwnAccountFreezesTheCompteListOnTheBudgetSide() {
        func separated(_ counterpartId: String?, selected: String = "compte-courant") -> [String] {
            ids(AccountSides.accountChoices(
                Self.book, request: .account(selectedId: selected, counterpartId: counterpartId)
            ).separated)
        }

        #expect(separated("chantier-dupont").isEmpty)
        #expect(separated("livret").isEmpty)
        #expect(separated("credit-auto") == ["chantier-dupont", "compte-commun", "pret-dupont"])
        #expect(separated(nil) == ["chantier-dupont", "compte-commun", "pret-dupont"])
        #expect(separated("chantier-dupont", selected: "compte-commun") == ["compte-commun"])
    }

    // MARK: - keptCounterpart

    private func kept(
        _ from: (kind: TransactionKind, counterpartId: String?),
        _ to: (kind: TransactionKind, accountId: String?),
        stored: StoredCounterpart? = nil
    ) -> String? {
        AccountSides.keptCounterpart(Self.book, from: from, to: to, stored: stored)
    }

    @Test
    func keptCounterpart_keepsWhatTheNewListStillOffers() {
        #expect(kept((.expense, "compte-commun"), (.saving, "compte-courant")) == "compte-commun")
        #expect(kept((.saving, "compte-commun"), (.expense, "compte-courant")) == "compte-commun")
    }

    @Test
    func keptCounterpart_clearsWhatItNoLongerOffersAndEverythingAcrossARevenu() {
        #expect(kept((.expense, "credit-auto"), (.saving, "compte-courant")) == nil)
        #expect(kept((.saving, "livret"), (.income, "compte-courant")) == nil)
        #expect(kept((.income, "chantier-dupont"), (.expense, "compte-courant")) == nil)
    }

    @Test
    func keptCounterpart_clearsAnOwnAccountWhenTheCompteGoesSeparatedButKeepsADebt() {
        #expect(kept((.saving, "compte-commun"), (.saving, "chantier-dupont")) == nil)
        #expect(kept((.expense, "credit-auto"), (.expense, "chantier-dupont")) == "credit-auto")
    }

    @Test
    func keptCounterpart_givesBackTheStoredOneOnTheStoredNatureAndCompte() {
        let stored = StoredCounterpart(kind: .expense, accountId: "compte-courant", counterpartId: "compte-commun")

        #expect(kept((.expense, nil), (.expense, "compte-courant"), stored: stored) == "compte-commun")
    }

    @Test
    func keptCounterpart_keepsARevenuOriginOnTheSameNature() {
        #expect(kept((.income, "chantier-dupont"), (.income, "livret")) == "chantier-dupont")
    }

    @Test
    func keptCounterpart_keepsAFrozenRevenuOriginOnAnArchivedAccountWhenTheCompteChanges() {
        let stored = StoredCounterpart(kind: .income, accountId: "chantier-dupont", counterpartId: "ancien-commun")

        #expect(kept((.income, "ancien-commun"), (.income, "livret"), stored: stored) == "ancien-commun")
    }

    @Test
    func keptCounterpart_dropsAFrozenRevenuOriginWhenTheCompteGoesSeparated() {
        let stored = StoredCounterpart(kind: .income, accountId: "livret", counterpartId: "ancien-commun")

        #expect(kept((.income, "ancien-commun"), (.income, "chantier-dupont"), stored: stored) == nil)
    }
}
