import Foundation
@testable import Pulpe
import Testing

/// PUL-393: how the shared effect block reads a transfer.
@Suite("MovementImpact, transfer")
struct MovementImpactTransferTests {
    private typealias Fixtures = TransferFixtures

    private func impact(
        _ amount: Decimal, from: String, to: String, at: Date = Fixtures.now, accounts: [Asset] = Fixtures.book
    ) -> MovementImpact? {
        let item = MovementEffect.TransferItem(
            amount: amount, fromAssetId: from, toAssetId: to, transferredAt: at, isCreation: false
        )
        return MovementImpact(effect: MovementEffect.transfer(
            accounts: accounts, rates: Fixtures.rates, baseCurrency: .chf, before: nil, after: item
        ))
    }

    @Test("the disponible does not move and no figure of it is shown")
    func disponibleStaysPut() throws {
        let impact = try #require(impact(600, from: "compte-courant", to: "revolut"))

        #expect(impact.tone == .neutral)
        #expect(impact.title(currency: .chf) == "Ton disponible ne bouge pas")
        #expect(impact.accounts.map(\.name) == ["Compte courant", "Revolut"])
    }

    @Test("CA10: an account whose entry already holds the transfer reads « déjà compris » with that entry's day")
    func includedLine() throws {
        let impact = try #require(impact(
            600, from: "compte-courant", to: "revolut", at: Fixtures.date("2026-11-10T23:00:00Z")
        ))
        let lines = impact.accounts.map(ImpactBlock.AccountLine.init)
        let revolut = try #require(lines.last)

        #expect(lines.first?.includedIn == nil)
        #expect(revolut.includedIn == Fixtures.date("2026-11-11T08:00:00Z"))
        let day = Fixtures.date("2026-11-11T08:00:00Z")
        let dayFr = Formatters.dayMonthLabel(for: day, in: .fr)
        let dayEn = Formatters.dayMonthLabel(for: day, in: .en)
        #expect(revolut.includedText(now: Fixtures.now, language: .fr)
            == "Revolut : déjà compris dans ta saisie du \(dayFr)")
        #expect(revolut.includedText(now: Fixtures.now, language: .en)
            == "Revolut: already in your entry of \(dayEn)")
        #expect(lines.first?.includedText(now: Fixtures.now, language: .fr) == nil)
    }

    @Test("two accounts with the same name give two distinct lines")
    func sameNameKeepsTwoLines() throws {
        let first = Fixtures.account("a", "Compte", latestValue: 100)
        let second = Fixtures.account("b", "Compte", latestValue: 50)
        let impact = try #require(impact(30, from: "a", to: "b", accounts: [first, second]))
        let ids = impact.accounts.map(ImpactBlock.AccountLine.init).map(\.id)

        #expect(ids == ["a", "b"])
        #expect(Set(ids).count == 2)
    }

    @Test("the lines of a movement keep reading as before: no « déjà compris »")
    func movementLinesAreUnchanged() {
        let account = MovementEffect.Account(
            accountId: "x", name: "Chantier Dupont", direction: .own, currency: .chf, before: 20000, after: 19920
        )
        let line = ImpactBlock.AccountLine(account)

        #expect(line.includedIn == nil)
        #expect(line.includedText(now: Fixtures.now, language: .fr) == nil)
        #expect(line.title == "Chantier Dupont")
    }

    @Test("PUL-409: the variation of an account reads at the cent, with a real minus, and is nil when it does not move")
    func accountVariation_movedOrStill_readsAtTheCentOrNil() {
        func line(_ before: Decimal, _ after: Decimal, _ direction: AssetDirection = .own) -> ImpactBlock.AccountLine {
            ImpactBlock.AccountLine(MovementEffect.Account(
                accountId: "x", name: "Revolut", direction: direction, currency: .chf, before: before, after: after
            ))
        }

        #expect(line(200, 157).deltaText(blockCurrency: .chf) == "\u{2212}43")
        #expect(line(0, 5000).deltaText(blockCurrency: .chf) == "+5\u{2019}000")
        #expect(line(200, 200).deltaText(blockCurrency: .chf) == nil)
        #expect(line(200, 200.004).deltaText(blockCurrency: .chf) == nil)
        #expect(line(200, 157.5).deltaText(blockCurrency: .chf) == "\u{2212}42.50")
        #expect(line(200, 157).title == "Revolut")
        #expect(line(200, 157, .owe).title == "Reste dû sur Revolut")
    }
}
