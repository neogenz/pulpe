import Foundation
@testable import Pulpe
import Testing

/// What a movement does when its account is separated from the budget (PUL-389): the disponible
/// stays, the account line moves, and with the flag off only the disponible is announced.
@MainActor
struct MovementImpactSeparatedTests {
    private func ledger(flag: Bool) async -> MonthLedger {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(id: "chantier", name: "Chantier Dupont", separatedFromBudget: true),
        ])
        let store = AssetStore(service: service)
        await store.forceRefresh()
        let income = TestDataFactory.createBudgetLine(id: "salary", amount: 6000, kind: .income)
        return store.informing(MonthLedger(lines: [income], transactions: [], rollover: 0), flagEnabled: flag)
    }

    @Test("a forecast filed on a separated account leaves the disponible alone and moves the account")
    func forecast_onSeparatedAccount_keepsTheDisponible() async throws {
        let impact = try #require(MovementImpact.forecast(
            ledger: await ledger(flag: true), kind: .expense, amount: 500, accountId: "chantier"
        ))

        #expect(impact.delta == 0)
        #expect(impact.before == 6000)
        #expect(impact.accounts.map(\.name) == ["Chantier Dupont"])
        #expect(impact.accounts.first?.after != impact.accounts.first?.before)
    }

    @Test("the same forecast on no account lowers the disponible")
    func forecast_onNoAccount_lowersTheDisponible() async throws {
        let base = await ledger(flag: true)
        let impact = try #require(MovementImpact.forecast(ledger: base, kind: .expense, amount: 500))

        #expect(impact.delta == -500)
        #expect(impact.accounts.isEmpty)
    }

    @Test("flag off: no account line, and a separated account still never counts in the disponible")
    func forecast_flagOff_announcesTheDisponibleOnly() async throws {
        let impact = try #require(MovementImpact.forecast(
            ledger: await ledger(flag: false), kind: .expense, amount: 500, accountId: "chantier"
        ))

        #expect(impact.accounts.isEmpty)
    }

    @Test("removing a separated prévision announces a disponible that does not move")
    func removal_ofSeparatedLine_isNeutral() async {
        let line = TestDataFactory.createBudgetLine(id: "sep", amount: 300, accountId: "chantier")
        var base = await ledger(flag: true)
        base.sides.lines = [line]

        let impact = MovementImpact.change(in: base, before: MovementEffect.Item(line: line), after: nil)

        #expect(impact.delta == 0)
    }

    @Test("editing a checked separated movement keeps its pointing date: no account line when nothing moves")
    func edit_ofCheckedMovement_keepsTheStoredCheckedAt() async throws {
        let entryDate = TestDataFactory.fixedCheckedDate.addingTimeInterval(5 * 86400)
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(
                id: "chantier", name: "Chantier Dupont", latestValue: 15000, latestRecordedAt: entryDate,
                separatedFromBudget: true
            ),
        ])
        let store = AssetStore(service: service)
        await store.forceRefresh()
        // Menuisier 5 000 was checked before the 15 000 entry of the account.
        let menuisier = TestDataFactory.createTransaction(
            id: "menuisier", amount: 5000, isChecked: true, accountId: "chantier"
        )
        var base = MonthLedger(lines: [], transactions: [], rollover: 0)
        base.sides.transactions = [menuisier]
        let ledger = store.informing(base, flagEnabled: true)

        let impact = MovementImpact.compute(
            ledger: ledger, editing: menuisier,
            draft: .init(kind: .expense, amount: 5500, lineId: nil, accountId: "chantier", isChecked: true),
            now: entryDate.addingTimeInterval(5 * 86400)
        )

        #expect(impact?.accounts.isEmpty ?? true)
    }
}
