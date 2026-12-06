import Foundation
@testable import Pulpe
import Testing

/// The separated accounts' values read again after a pointing or a choice (PUL-391), and « Noter un revenu » aimed at them.
@MainActor
struct ReconcileSeparatedReloadTests {
    private static let now = ISO8601DateFormatter().date(from: "2026-11-12T10:00:00Z") ?? .distantPast
    private static let entry = ISO8601DateFormatter().date(from: "2026-11-01T08:00:00Z") ?? .distantPast

    private static func chantier(_ value: Decimal) -> Asset {
        TestDataFactory.makeAsset(
            id: "chantier", name: "Chantier Dupont", latestValue: value, latestRecordedAt: entry,
            separatedFromBudget: true
        )
    }

    private func makeFlow(
        bank: String, chosen: Bool, succeeds: Bool = false, readFailed: Bool = false
    ) -> ReconcileAccountsFlow {
        let flow = ReconcileAccountsFlow(
            budgetId: "budget-current", entryName: "Écart avec mes comptes",
            createTransaction: { _ in
                guard succeeds else { throw CancellationError() }
                return TestDataFactory.createTransaction()
            },
            onAdjustmentCreated: { _ in }, onCompleted: { _ in },
            separatedAccounts: [Self.chantier(20_000)], isSeparatedReadFailed: readFailed, now: { Self.now }
        )
        flow.accounts[0].amountText = bank
        if chosen { flow.toggleSeparated(id: "chantier") }
        flow.compare()
        return flow
    }

    private func carreleurSection(isChecked: Bool = false) -> SeparatedAccountMovements {
        var line = TestDataFactory.createBudgetLine(
            id: "carreleur", budgetId: "budget-current", name: "Carreleur", amount: 3_000, recurrence: .oneOff
        )
        line.accountId = "chantier"
        return SeparatedAccountMovements(
            accountId: "chantier", accountName: "Chantier Dupont",
            budgetLines: [isChecked ? line.toggled() : line], transactions: []
        )
    }

    @Test("« Noter un revenu » answers the comparison read with the chosen accounts' movements")
    func submitReasonIncome_withChosenAccount_writes() async throws {
        let flow = makeFlow(bank: "26000", chosen: true, succeeds: true)
        var prime = TestDataFactory.createTransaction(id: "prime", amount: 1_000, kind: .income)
        prime.accountId = "chantier"
        let section = SeparatedAccountMovements(
            accountId: "chantier", accountName: "Chantier Dupont", budgetLines: [], transactions: [prime]
        )
        let withAccounts = try #require(flow.comparison(
            realizedBalance: 5_000, lines: [], transactions: [], separatedSections: [section], currency: .chf
        ))
        let withoutAccounts = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: []))
        #expect(withAccounts.screen != withoutAccounts.screen)

        let stale = await flow.submitReasonIncome(
            gap: 1_000, screen: withAccounts.screen, current: withoutAccounts,
            realizedBalance: 5_000, of: "budget-current"
        )
        #expect(stale == .ignored)
        let written = await flow.submitReasonIncome(
            gap: 1_000, screen: withAccounts.screen, current: withAccounts,
            realizedBalance: 5_000, of: "budget-current"
        )
        #expect(written == .written)
    }

    @Test("a failed re-read keeps the old values and blocks « Noter l'écart » until a read succeeds")
    func reloadSeparatedValues_failure_blocksTheWriteUntilItSucceeds() async throws {
        let flow = makeFlow(bank: "22500", chosen: true)
        #expect(flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))

        await flow.reloadSeparatedValues { nil }

        #expect(flow.hasStaleSeparatedValues)
        #expect(flow.chosenSeparated.map(\.latestValue) == [20_000])
        #expect(!flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))

        await flow.reloadSeparatedValues { [Self.chantier(17_000)] }

        #expect(!flow.hasStaleSeparatedValues)
        #expect(flow.chosenSeparated.map(\.latestValue) == [17_000])
        #expect(flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))
    }

    @Test("choosing no account any more clears the failure")
    func reloadSeparatedValues_failure_clearsOnceNoAccountIsChosen() async {
        let flow = makeFlow(bank: "22000", chosen: true)
        await flow.reloadSeparatedValues { nil }
        #expect(flow.hasStaleSeparatedValues)

        flow.toggleSeparated(id: "chantier")

        #expect(!flow.hasStaleSeparatedValues)
        #expect(flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))
    }

    @Test("a pointing whose re-read fails flags the values as stale")
    func check_reloadFailure_flagsStale() async throws {
        let flow = makeFlow(bank: "22000", chosen: true)
        let section = carreleurSection()
        let opened = try #require(flow.comparison(
            realizedBalance: 5_000, lines: [], transactions: [], separatedSections: [section], currency: .chf
        ))

        #expect(flow.beginCheck())
        #expect(await flow.check(
            try #require(opened.suggestions.first), realizedBalance: 5_000, reloadSeparated: { nil }, using: { true }
        ))

        #expect(flow.hasStaleSeparatedValues)
    }

    @Test("a read after choosing an account blocks the gap until one succeeds")
    func reloadSeparatedValues_afterChoosing_blocksOnFailure() async {
        // The read after a pointing made with nothing chosen failed: Chantier moved from 20 000 to 18 000.
        let flow = makeFlow(bank: "22000", chosen: false)
        var reads = 0
        await flow.reloadSeparatedValues {
            reads += 1
            return nil
        }
        #expect(reads == 1)

        flow.toggleSeparated(id: "chantier")
        await flow.reloadSeparatedValues {
            reads += 1
            return nil
        }
        #expect(reads == 2)
        #expect(!flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))

        await flow.reloadSeparatedValues { [Self.chantier(18_000)] }
        #expect(flow.chosenSeparated.map(\.latestValue) == [18_000])
        #expect(flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))
    }

    @Test("« Noter l'écart » waits while a read of the separated accounts is out")
    func canSubmitAdjustment_whileReloading_isFalse() async {
        let flow = makeFlow(bank: "22500", chosen: true)
        var duringRead: Bool?
        await flow.reloadSeparatedValues {
            duringRead = flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current")
            return [Self.chantier(20_000)]
        }
        #expect(duringRead == false)
        #expect(flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))
    }

    @Test("« Réessayer », « Choisir », a pointing and « Oui, le retirer » wait while a pointing or a read is out")
    func isBusy_whilePointingOrReading_blocksTheOtherReads() async throws {
        let flow = makeFlow(bank: "22000", chosen: true)
        let opened = try #require(flow.comparison(
            realizedBalance: 5_000, lines: [], transactions: [], separatedSections: [carreleurSection()],
            currency: .chf
        ))
        var busyWhilePointing: Bool?
        var busyWhileReading: Bool?
        var pointingWhileReading: Bool?
        var readsWhileBusy = 0
        let read: () async -> [Asset]? = {
            readsWhileBusy += 1
            return nil
        }

        #expect(flow.beginCheck())
        #expect(await flow.check(
            try #require(opened.suggestions.first), realizedBalance: 5_000, reloadSeparated: { nil },
            using: {
                busyWhilePointing = flow.isBusy
                await flow.take(id: "chantier", reloadSeparated: read)
                return true
            }
        ))
        await flow.reloadSeparatedValues {
            busyWhileReading = flow.isBusy
            pointingWhileReading = flow.beginCheck()
            await flow.take(id: "chantier", reloadSeparated: read)
            // « Choisir » closed during the read.
            await flow.reloadSeparatedValues(using: read)
            return [Self.chantier(17_000)]
        }

        #expect(busyWhilePointing == true)
        #expect(busyWhileReading == true)
        #expect(pointingWhileReading == false)
        #expect(readsWhileBusy == 0)
        #expect(!flow.isBusy)
    }

    @Test("« autres à cocher » never counts a goal withdrawal of a chosen account, consumed by a pointed income or not")
    func othersToCheck_skipsGoalWithdrawalsOfChosenAccounts() {
        let flow = makeFlow(bank: "22000", chosen: true)
        var withdrawal = TestDataFactory.createBudgetLine(
            id: "retrait", budgetId: "budget-current", name: "Retrait", amount: 3_000, kind: .income,
            recurrence: .oneOff
        )
        withdrawal.accountId = "chantier"
        withdrawal.sourceSavingsGoalId = "goal"
        var pointedIncome = TestDataFactory.createTransaction(
            id: "revenu", budgetId: "budget-current", budgetLineId: "retrait", amount: 3_000, kind: .income,
            isChecked: true
        )
        pointedIncome.accountId = "chantier"
        let section = SeparatedAccountMovements(
            accountId: "chantier", accountName: "Chantier Dupont",
            budgetLines: [withdrawal, carreleurSection().budgetLines[0]], transactions: [pointedIncome]
        )

        let others = flow.othersToCheck(budgetItems: [], sections: [section], currency: .chf, excluding: [])

        #expect(others.map(\.id) == ["bl-carreleur"])
    }

    // MARK: - Earlier months (PUL-388)

    private func earlierOctober() -> EarlierSeparatedMonth {
        var plombier = TestDataFactory.createBudgetLine(
            id: "plombier", budgetId: "budget-current", name: "Plombier", amount: 500, recurrence: .oneOff
        )
        plombier.accountId = "chantier"
        let section = carreleurSection()
        return EarlierSeparatedMonth(
            budgetId: "budget-october", month: 10, year: 2026,
            separatedAccounts: [SeparatedAccountMovements(
                accountId: "chantier", accountName: "Chantier Dupont",
                budgetLines: section.budgetLines + [plombier], transactions: []
            )]
        )
    }

    @Test("pointing October's Carreleur goes by the earlier route, leaves the list, and Chantier is read at 17 000")
    func check_anEarlierItem_isPointedThenReread() async throws {
        let flow = makeFlow(bank: "22000", chosen: true)
        await flow.loadEarlier { [earlierOctober()] }
        let row = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: [])?.suggestions.first)
        #expect(row.earlierMonth == .init(month: 10, year: 2026))
        var pointed: [ReconcileAccountsFlow.Suggestion.Target] = []
        let checking = ReconciliationChecking(
            items: [], transactions: [], budgetLines: [], syncingTransactionIds: [], syncingBudgetLineIds: [],
            toggle: { _ in false },
            toggleEarlier: { target in pointed.append(target) }
        )

        #expect(flow.beginCheck())
        #expect(await flow.check(
            row, realizedBalance: 5_000, reloadSeparated: { [Self.chantier(17_000)] }, reloadEarlier: { [] },
            using: { (try? await checking.check(row)) ?? false }
        ))

        #expect(pointed == [row.target])
        #expect(flow.earlier.isEmpty)
        let after = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: []))
        #expect(after.deductions.map(\.value) == [17_000])
        #expect(after.gap == 0)
    }

    @Test("a failed earlier read keeps the pointed item out and blocks nothing")
    func loadEarlier_failure_isSilent() async throws {
        let flow = makeFlow(bank: "22000", chosen: true)
        await flow.loadEarlier { nil }
        #expect(flow.earlier.isEmpty)
        #expect(flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))

        await flow.loadEarlier { [earlierOctober()] }
        let row = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: [])?.suggestions.first)
        #expect(flow.beginCheck())
        #expect(await flow.check(
            row, realizedBalance: 5_000, reloadSeparated: { [Self.chantier(20_000)] }, reloadEarlier: { nil },
            using: { true }
        ))

        #expect(flow.earlier.flatMap(\.separatedAccounts).flatMap(\.budgetLines).map(\.id) == ["plombier"])
        #expect(!flow.hasStaleSeparatedValues)
    }

    @Test("a pointing of an earlier month drops the cached budget details, so reopening it shows it pointed")
    func check_anEarlierItem_invalidatesTheBudgetCache() async throws {
        let cache = BudgetDetailCache.shared
        cache.store(
            budgetId: "budget-october", budget: TestDataFactory.createBudget(id: "budget-october"),
            budgetLines: [], transactions: []
        )
        var earlier = ReconcileAccountsFlow.Suggestion(.budgetLine(carreleurSection().budgetLines[0]))
        earlier.earlierMonth = .init(month: 10, year: 2026)
        let checking = ReconciliationChecking(
            items: [], transactions: [], budgetLines: [], syncingTransactionIds: [], syncingBudgetLineIds: [],
            toggle: { _ in false }, toggleEarlier: { _ in }
        )

        #expect(try await checking.check(earlier))

        #expect(cache.get(budgetId: "budget-october") == nil)
    }

    @Test("a refused pointing of an earlier row keeps the row and carries the server's refusal")
    func check_aRefusedEarlierPointing_keepsTheRow() async throws {
        let flow = makeFlow(bank: "22000", chosen: true)
        await flow.loadEarlier { [earlierOctober()] }
        let row = try #require(flow.comparison(realizedBalance: 5_000, lines: [], transactions: [])?.suggestions.first)
        let checking = ReconciliationChecking(
            items: [], transactions: [], budgetLines: [], syncingTransactionIds: [], syncingBudgetLineIds: [],
            toggle: { _ in false }, toggleEarlier: { _ in throw APIError.assetCreateFailed }
        )

        #expect(flow.beginCheck())
        var refusal: (any Error)?
        let didCheck = await flow.check(row, realizedBalance: 5_000, using: {
            do { return try await checking.check(row) } catch {
                refusal = error
                return false
            }
        })

        #expect(!didCheck)
        #expect(refusal?.localizedDescription == APIError.assetCreateFailed.localizedDescription)
        #expect(flow.earlier.flatMap(\.separatedAccounts).flatMap(\.budgetLines).count == 2)
    }

    @Test("with no separated account the earlier route is never asked")
    func loadEarlier_withoutSeparatedAccount_asksNothing() async {
        let flow = ReconcileAccountsFlow(
            budgetId: "budget-current", entryName: "Écart avec mes comptes",
            createTransaction: { _ in throw CancellationError() }, onAdjustmentCreated: { _ in },
            onCompleted: { _ in }
        )
        var reads = 0
        await flow.loadEarlier {
            reads += 1
            return []
        }
        #expect(reads == 0)
    }
}

extension ReconcileSeparatedReloadTests {
    @Test("« Choisir » closing reads the accounts only when one is chosen")
    func finishChoosing_readsOnlyWithAChosenAccount() async {
        let flow = makeFlow(bank: "22000", chosen: false)
        var reads = 0
        await flow.finishChoosing {
            reads += 1
            return nil
        }
        #expect(reads == 0)

        flow.toggleSeparated(id: "chantier")
        await flow.finishChoosing {
            reads += 1
            return nil
        }
        #expect(reads == 1)
    }

    @Test("a pointing with no chosen account still reads the accounts, so a later tick sees fresh values")
    func check_withoutChosenAccount_readsForTheNextTick() async throws {
        let flow = makeFlow(bank: "5000", chosen: false)
        let suggestion = ReconcileAccountsFlow.Suggestion(.budgetLine(
            TestDataFactory.createBudgetLine(id: "l", budgetId: "budget-current", name: "L", amount: 10)
        ))

        #expect(flow.beginCheck())
        #expect(await flow.check(suggestion, realizedBalance: 5_000, reloadSeparated: {
            [Self.chantier(19_000)]
        }, using: { true }))

        flow.toggleSeparated(id: "chantier")
        #expect(flow.chosenSeparated.map(\.latestValue) == [19_000])
        #expect(!flow.hasStaleSeparatedValues)
    }

    @Test("a pointing with no chosen account whose read fails flags the values stale once one is ticked")
    func check_withoutChosenAccount_failedRead_flagsTheNextTick() async throws {
        let flow = makeFlow(bank: "5000", chosen: false)
        let suggestion = ReconcileAccountsFlow.Suggestion(.budgetLine(
            TestDataFactory.createBudgetLine(id: "l", budgetId: "budget-current", name: "L", amount: 10)
        ))

        #expect(flow.beginCheck())
        #expect(await flow.check(suggestion, realizedBalance: 5_000, reloadSeparated: { nil }, using: { true }))
        #expect(!flow.hasStaleSeparatedValues)

        flow.toggleSeparated(id: "chantier")
        #expect(flow.hasStaleSeparatedValues)
    }

    @Test("a failed opening read with cached accounts blocks the gap once an account is chosen, until a read succeeds")
    func openingReadFailed_staleOnceChosen() async {
        let flow = makeFlow(bank: "22500", chosen: false, readFailed: true)
        #expect(!flow.hasStaleSeparatedValues)
        #expect(flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))

        flow.toggleSeparated(id: "chantier")
        #expect(flow.hasStaleSeparatedValues)
        #expect(!flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))

        await flow.reloadSeparatedValues { [Self.chantier(15_000)] }
        #expect(!flow.hasStaleSeparatedValues)
        #expect(flow.canSubmitAdjustment(realizedBalance: 5_000, of: "budget-current"))
    }
}
