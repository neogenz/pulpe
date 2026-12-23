import Foundation
@testable import Pulpe
import Testing

/// The savings-goal origin rule of the movement sheet (PUL-329): who may be offered
/// it, what gets sent, and what blocks the button.
struct MovementSheetTests {
    private func origin(
        kind: TransactionKind,
        isEnabled: Bool = true,
        goalId: String? = "goal-1",
        isWithdrawalReady: Bool = true,
        hasConversionFailed: Bool = false,
        savings: SavingsOrigin = .goal
    ) -> MovementSheet.SavingsOriginRule {
        MovementSheet.SavingsOriginRule(
            kind: kind,
            isEnabled: isEnabled,
            goalId: goalId,
            isWithdrawalReady: isWithdrawalReady,
            hasConversionFailed: hasConversionFailed,
            origin: savings
        )
    }

    @Test("the effect names what is left in the forecast only when it changes")
    func remainingNote_needsAChange() {
        let note = { (before: Decimal, after: Decimal) in
            MovementSheet.remainingNote(line: "Courses", before: before, after: after, currency: .chf)
        }
        #expect(note(188, 188) == nil)
        #expect(note(-10, 0) == nil)
        let left = Decimal(138).asAmount(for: .chf), before = Decimal(188).asAmount(for: .chf)
        #expect(note(188, 138) == AppLocale.string(
            "C'était prévu dans \("Courses") : il y reste \(left) au lieu de \(before)."
        ))
    }

    @Test("each forecast of the picker says where it stands, a separated account's too")
    @MainActor
    func pickerCaption_followsWhatIsLeft() {
        #expect(MovementLinePicker.trailingCaption(available: -50, isPlannedList: false) == "au-delà")
        #expect(MovementLinePicker.trailingCaption(available: 50, isPlannedList: false) == "reste")
        #expect(MovementLinePicker.trailingCaption(available: 0, isPlannedList: true) == "prévus")
    }

    @Test("« À remettre » hands over to the withdrawal: no goal sent, nothing blocks")
    func repay_routesWithoutAGoal() {
        let repay = origin(kind: .income, goalId: nil, isWithdrawalReady: false, savings: .repay)

        #expect(repay.routesToWithdrawal)
        #expect(repay.sourceSavingsGoalId == nil)
        #expect(!repay.blocksSubmission)
        #expect(repay.blockingReason == nil)
    }

    @Test("« À remettre » never routes when opted out or for another kind")
    func repay_needsAnIncomeThatOptedIn() {
        #expect(!origin(kind: .income, isEnabled: false, savings: .repay).routesToWithdrawal)
        #expect(!origin(kind: .expense, savings: .repay).routesToWithdrawal)
        #expect(!origin(kind: .income).routesToWithdrawal)
    }

    @Test("the date defaults to today")
    func defaults_dateIsToday() {
        let now = Date(timeIntervalSince1970: 1_755_800_000)
        #expect(MovementSheet.Defaults.transactionDate(now: now) == now)
    }

    @Test("the operation is checked by default")
    func defaults_isChecked() {
        #expect(MovementSheet.Defaults.isChecked)
    }

    @Test("the origin is offered to an income only", arguments: TransactionKind.allCases)
    func origin_isOfferedToIncomeOnly(kind: TransactionKind) {
        #expect(origin(kind: kind).isOffered == (kind == .income))
    }

    @Test("an income that opted in sends the chosen goal")
    func origin_sendsTheChosenGoal() {
        #expect(origin(kind: .income).sourceSavingsGoalId == "goal-1")
    }

    @Test("a goal left over from another kind is never sent")
    func origin_dropsTheGoalOnAnotherKind() {
        let expense = origin(kind: .expense)

        #expect(expense.sourceSavingsGoalId == nil)
        #expect(!expense.blocksSubmission)
    }

    @Test("opting out sends nothing and blocks nothing")
    func origin_optedOutSendsNothing() {
        let optedOut = origin(kind: .income, isEnabled: false, isWithdrawalReady: false)

        #expect(optedOut.sourceSavingsGoalId == nil)
        #expect(!optedOut.blocksSubmission)
    }

    @Test("an unusable withdrawal blocks the submission")
    func origin_blocksWhenTheWithdrawalIsNotReady() {
        #expect(origin(kind: .income, isWithdrawalReady: false).blocksSubmission)
        #expect(origin(kind: .income, goalId: nil, isWithdrawalReady: false).blocksSubmission)
    }

    // A refused conversion leaves nothing to weigh the goal's balance against,
    // so the button greys out. The picker cannot say why — it was never handed
    // an amount — and the sheet used to stay silent too.
    @Test("a refused conversion says why the button is greyed out")
    func origin_namesTheRefusedConversion() {
        let blocked = origin(kind: .income, isWithdrawalReady: false, hasConversionFailed: true)

        #expect(blocked.blocksSubmission)
        #expect(blocked.blockingReason == "Le taux de change est indisponible, réessaie dans un instant.")
    }

    @Test("a goal still to be chosen keeps priority over the conversion")
    func origin_namesTheMissingGoalFirst() {
        let noGoal = origin(
            kind: .income,
            goalId: nil,
            isWithdrawalReady: false,
            hasConversionFailed: true
        )

        #expect(noGoal.blockingReason == "Choisis l'objectif utilisé")
    }

    @Test("a withdrawal the picker accepts states no reason of its own")
    func origin_staysSilentWhenReady() {
        #expect(origin(kind: .income).blockingReason == nil)
        #expect(origin(kind: .expense, hasConversionFailed: true).blockingReason == nil)
    }

    // MARK: - Counterpart (PUL-396)

    private static let accounts = [
        TestDataFactory.makeAsset(id: "courant", name: "Compte courant"),
        TestDataFactory.makeAsset(id: "livret", name: "Livret"),
        TestDataFactory.makeAsset(id: "pilier", name: "3ème pilier", separatedFromBudget: true),
    ]

    private func counterpart(
        editing: Transaction? = nil, showsAccountField: Bool = true
    ) -> MovementSheet.CounterpartRule {
        MovementSheet.CounterpartRule(editing: editing, showsAccountField: showsAccountField)
    }

    @Test("« Versée sur » applies to a new Épargne or Dépense, « Tiré de » never to a new Revenu")
    func counterpart_onCreation() {
        #expect(counterpart().applies(to: .saving))
        #expect(counterpart().applies(to: .expense))
        #expect(!counterpart().applies(to: .income))
    }

    @Test("« Tiré de » applies only when editing a Revenu already linked")
    func counterpart_onIncomeEdit() {
        let linked = TestDataFactory.createTransaction(kind: .income, accountId: "courant", assetId: "pilier")
        let unlinked = TestDataFactory.createTransaction(kind: .income, accountId: "courant")

        #expect(counterpart(editing: linked).applies(to: .income))
        #expect(!counterpart(editing: unlinked).applies(to: .income))
    }

    @Test("no counterpart on a goal withdrawal or an allocated movement")
    func counterpart_neverOnWithdrawalOrAllocated() {
        let withdrawal = TestDataFactory.createTransaction(
            kind: .income, sourceSavingsGoalId: "goal-1", assetId: "pilier"
        )

        #expect(!counterpart(editing: withdrawal).applies(to: .income))
        #expect(!counterpart(showsAccountField: false).applies(to: .saving))
    }

    @Test("an edit keeps its counterpart from Épargne to Dépense when Dépense offers it")
    func counterpart_keptAcrossSavingAndExpense() {
        let tx = TestDataFactory.createTransaction(kind: .saving, accountId: "courant", assetId: "pilier")

        let kept = counterpart(editing: tx).kept(
            "pilier", accounts: Self.accounts, from: .saving, to: .expense, accountId: "courant"
        )

        #expect(kept == "pilier")
    }

    @Test("a budget account is dropped on Dépense, and comes back on Épargne")
    func counterpart_budgetAccountDroppedOnExpense() {
        let tx = TestDataFactory.createTransaction(kind: .saving, accountId: "courant", assetId: "livret")
        let rule = counterpart(editing: tx)

        let onExpense = rule.kept(
            "livret", accounts: Self.accounts, from: .saving, to: .expense, accountId: "courant"
        )
        let backOnSaving = rule.kept(
            onExpense, accounts: Self.accounts, from: .expense, to: .saving, accountId: "courant"
        )

        #expect(onExpense == nil)
        #expect(backOnSaving == "livret")
    }

    @Test("a linked Revenu keeps its origin, loses it as a Dépense; a new Revenu has none")
    func counterpart_incomeOrigin() {
        let tx = TestDataFactory.createTransaction(kind: .income, accountId: "courant", assetId: "pilier")
        let rule = counterpart(editing: tx)

        let staysIncome = rule.kept("pilier", accounts: Self.accounts, from: .income, to: .income, accountId: "courant")
        let becomesExpense = rule.kept(
            "pilier", accounts: Self.accounts, from: .income, to: .expense, accountId: "courant"
        )
        let newIncome = counterpart().kept(
            "pilier", accounts: Self.accounts, from: .saving, to: .income, accountId: nil
        )

        #expect(staysIncome == "pilier")
        #expect(becomesExpense == nil)
        #expect(newIncome == nil)
    }
}
