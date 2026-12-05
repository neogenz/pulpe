import Foundation
@testable import Pulpe
import Testing

/// PUL-393 — the twin of `shared/src/calculators/movement-effect-transfer.spec.ts`: we are on
/// 12 November 2026 at 09:00 UTC, base CHF, 1 EUR = 0.94 CHF.
@Suite("MovementEffect, transfer")
struct MovementEffectTransferTests {
    private typealias Item = MovementEffect.TransferItem

    private static func date(_ iso: String) -> Date {
        ISO8601DateFormatter().date(from: iso) ?? .distantPast
    }

    private static let now = date("2026-11-12T09:00:00Z")
    private static let martinEntry = date("2026-11-12T08:30:00Z")
    private static let rates: [SupportedCurrency: Decimal] = [.eur: Decimal(string: "0.94") ?? 1]

    private static func account(
        _ id: String,
        _ name: String,
        separated: Bool = false,
        currency: SupportedCurrency = .chf,
        latestValue: Decimal,
        recordedAt: Date = date("2026-11-01T08:00:00Z"),
        archivedAt: Date? = nil
    ) -> Asset {
        TestDataFactory.makeAsset(
            id: id, name: name, currency: currency, archivedAt: archivedAt, latestValue: latestValue,
            latestRecordedAt: recordedAt, separatedFromBudget: separated
        )
    }

    private static let courant = account("compte-courant", "Compte courant", latestValue: 5000)
    private static let revolut = account(
        "revolut", "Revolut", latestValue: 200, recordedAt: date("2026-11-11T08:00:00Z")
    )
    private static let dupont = account("chantier-dupont", "Chantier Dupont", separated: true, latestValue: 20000)
    private static let martin = account(
        "chantier-martin", "Chantier Martin", separated: true, latestValue: 3000, recordedAt: martinEntry
    )
    private static let lyon = account(
        "chantier-lyon", "Chantier Lyon", separated: true, currency: .eur, latestValue: 1000,
        recordedAt: date("2026-11-05T08:00:00Z")
    )
    private static let annecy = account(
        "chantier-annecy", "Chantier Annecy", separated: true, currency: .eur, latestValue: 500,
        recordedAt: date("2026-11-05T08:00:00Z")
    )
    private static let ancien = account(
        "ancien", "Ancien", latestValue: 300, archivedAt: date("2026-11-30T08:00:00Z")
    )
    /// The accounts come in the order of the shared case set, not the order of the lines.
    private static let book = [courant, revolut, dupont, martin, lyon, annecy, ancien]

    private static func transfer(
        _ amount: Decimal,
        _ from: String?,
        _ to: String?,
        at: Date = MovementEffectTransferTests.now,
        isCreation: Bool = false
    ) -> Item {
        Item(
            amount: amount, fromAssetId: from, toAssetId: to, transferredAt: at, isCreation: isCreation
        )
    }

    private func effect(
        _ before: Item?,
        _ after: Item?,
        accounts: [Asset] = MovementEffectTransferTests.book,
        rates: [SupportedCurrency: Decimal] = MovementEffectTransferTests.rates
    ) -> MovementEffect? {
        MovementEffect.transfer(
            accounts: accounts, rates: rates, baseCurrency: .chf, before: before, after: after
        )
    }

    private func lines(_ effect: MovementEffect?) -> [String] {
        effect?.accounts.map { line in
            let included = line.includedIn.map { " (\(ISO8601DateFormatter().string(from: $0)))" } ?? ""
            return "\(line.name): \(line.before) -> \(line.after)\(included)"
        } ?? []
    }

    private func withValues(
        _ values: [String: Decimal], recordedAt: [String: Date] = [:]
    ) -> [Asset] {
        Self.book.map { account in
            TestDataFactory.makeAsset(
                id: account.id, name: account.name, currency: account.currency, archivedAt: account.archivedAt,
                latestValue: values[account.id] ?? account.latestValue,
                latestRecordedAt: recordedAt[account.id] ?? account.latestRecordedAt,
                separatedFromBudget: account.separatedFromBudget
            )
        }
    }

    // MARK: - what counts (case 10)

    @Test
    func counts_aTransferAtTheEntryIsAlreadyInIt_aCreationLineCountsForItsToOnly() {
        let entry = Self.revolut.latestRecordedAt
        let plain = effect(nil, Self.transfer(100, "compte-courant", "revolut", at: entry))
        let creation = effect(nil, Self.transfer(100, "compte-courant", "revolut", at: entry, isCreation: true))

        #expect(lines(plain) == ["Compte courant: 5000 -> 4900", "Revolut: 200 -> 200 (2026-11-11T08:00:00Z)"])
        #expect(lines(creation) == ["Compte courant: 5000 -> 4900", "Revolut: 200 -> 300"])

        let fromRevolut = effect(nil, Self.transfer(100, "revolut", "compte-courant", at: entry, isCreation: true))
        #expect(lines(fromRevolut) == ["Revolut: 200 -> 200 (2026-11-11T08:00:00Z)", "Compte courant: 5000 -> 5100"])
    }

    // MARK: - the effect

    @Test
    func ca2_aTransferMovesBothAccountsAndLeavesTheDisponibleAlone() {
        let result = effect(nil, Self.transfer(600, "compte-courant", "revolut"))

        #expect(result?.available == .init(before: 0, after: 0, delta: 0))
        #expect(result?.onceChecked == false)
        #expect(lines(result) == ["Compte courant: 5000 -> 4400", "Revolut: 200 -> 800"])
    }

    @Test
    func ca6_betweenTwoSeparatedAccounts() {
        let result = effect(nil, Self.transfer(2000, "chantier-dupont", "chantier-martin"))

        #expect(lines(result) == ["Chantier Dupont: 20000 -> 18000", "Chantier Martin: 3000 -> 5000"])
    }

    @Test
    func ca8_editingTheAmountMovesOnlyTheDifference() {
        let result = effect(
            Self.transfer(600, "compte-courant", "revolut"), Self.transfer(700, "compte-courant", "revolut"),
            accounts: withValues(["compte-courant": 4400, "revolut": 800])
        )

        #expect(lines(result) == ["Compte courant: 4400 -> 4300", "Revolut: 800 -> 900"])
    }

    @Test
    func ca9_deletingGivesTheMoneyBack() {
        let result = effect(
            Self.transfer(700, "compte-courant", "revolut"), nil,
            accounts: withValues(["compte-courant": 4300, "revolut": 900])
        )

        #expect(lines(result) == ["Compte courant: 4300 -> 5000", "Revolut: 900 -> 200"])
    }

    @Test
    func ca10_aTransferDatedBeforeTheEntryOfRevolutIsAlreadyInIt() {
        let result = effect(
            nil, Self.transfer(600, "compte-courant", "revolut", at: Self.date("2026-11-10T23:00:00Z"))
        )

        #expect(lines(result) == ["Compte courant: 5000 -> 4400", "Revolut: 200 -> 200 (2026-11-11T08:00:00Z)"])
    }

    @Test
    func ca10_movingTheDateBeforeTheEntryLeavesOnlyTheAccountThatAlreadyHoldsIt() {
        let result = effect(
            Self.transfer(600, "compte-courant", "revolut", at: Self.date("2026-11-09T23:00:00Z")),
            Self.transfer(600, "compte-courant", "revolut", at: Self.date("2026-11-10T23:00:00Z"))
        )

        #expect(lines(result) == ["Revolut: 200 -> 200 (2026-11-11T08:00:00Z)"])
    }

    @Test
    func ca11_aCreationLineTakesTheMoneyFromItsSourceOnlyUntilTheAccountExists() {
        let result = effect(nil, Self.transfer(3000, "compte-courant", nil, isCreation: true))

        #expect(lines(result) == ["Compte courant: 5000 -> 2000"])
    }

    private func creation(_ amount: Decimal) -> Item {
        Self.transfer(amount, "compte-courant", "chantier-martin", at: Self.martinEntry, isCreation: true)
    }

    @Test
    func ca14_editingACreationLineMovesBothAccounts() {
        let result = effect(creation(3000), creation(3500), accounts: withValues(["compte-courant": 2000]))

        #expect(lines(result) == ["Compte courant: 2000 -> 1500", "Chantier Martin: 3000 -> 3500"])
    }

    @Test
    func ca14_aLaterEntryOfChantierMartinAlreadyHoldsTheChange() {
        let later = Self.date("2026-11-12T08:45:00Z")
        let accounts = withValues(["compte-courant": 2000], recordedAt: ["chantier-martin": later])

        let result = effect(creation(3000), creation(3500), accounts: accounts)

        #expect(lines(result) == [
            "Compte courant: 2000 -> 1500", "Chantier Martin: 3000 -> 3000 (2026-11-12T08:45:00Z)"
        ])
    }

    @Test
    func ca15_deletingACreationLineGivesTheMoneyBackAndEmptiesTheAccount() {
        let result = effect(creation(3000), nil, accounts: withValues(["compte-courant": 2000]))

        #expect(lines(result) == ["Compte courant: 2000 -> 5000", "Chantier Martin: 3000 -> 0"])
    }

    @Test
    func overdraft_isShownAsANegativeValue() {
        let result = effect(nil, Self.transfer(6000, "compte-courant", "revolut"))

        #expect(result?.accounts.first?.after == -1000)
    }

    @Test
    func announcesNothingWhenNothingChangesOrForAnAmountOfZero() {
        let same = Self.transfer(600, "compte-courant", "revolut")

        #expect(effect(same, same) == nil)
        #expect(effect(nil, Self.transfer(0, "compte-courant", "revolut")) == nil)
        #expect(effect(nil, nil) == nil)
    }

    @Test
    func neverConverts_anEurTransferMovesEurAccountsByItsAmount() {
        let result = effect(nil, Self.transfer(100, "chantier-lyon", "chantier-annecy"))

        #expect(lines(result) == ["Chantier Lyon: 1000 -> 900", "Chantier Annecy: 500 -> 600"])
    }

    @Test
    func showsNoLineForAnEurAccountWithoutARate() {
        let result = effect(nil, Self.transfer(100, "chantier-lyon", "chantier-annecy"), rates: [:])

        #expect(result?.accounts.isEmpty == true)
    }

    @Test
    func showsNoLineForAnArchivedAccount() {
        let result = effect(
            Self.transfer(100, "compte-courant", "ancien"), Self.transfer(150, "compte-courant", "ancien")
        )

        #expect(lines(result) == ["Compte courant: 5000 -> 4950"])
    }
}
