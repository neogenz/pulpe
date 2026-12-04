import Foundation
import Observation

/// State of one "Comparer avec mes comptes" presentation (PUL-351). Owned by
/// `ReconcileAccountsSheet` through `@State`: closing it by hand discards every account typed
/// here, only a sheet lost to a lock hands its `draft` to the next one. Foundation-only so
/// its rules run without UIKit.
@Observable @MainActor
final class ReconcileAccountsFlow {
    /// Form input, bound field by field.
    var accounts: [AccountReconciliation.Account] {
        didSet { forgetOverridesOnHoldersChange() }
    }
    /// « Écart avec mes comptes », in the interface language: the name of the one entry I can note.
    private let entryName: String

    /// The create call is in flight: nothing ends the comparison, goes back or leaves the sheet
    /// before it lands, and a second tap does nothing.
    private(set) var isSubmitting = false
    /// The flow reached its end once. Nothing is written or tracked after it, even if the
    /// sheet still shows for a frame while it dismisses.
    private(set) var isCompleted = false
    /// The balances went to Mon patrimoine: once per sheet.
    @ObservationIgnored var hasAppliedAccountLinks = false

    /// What a write did. A refusal carries no error: the sheet reports it with one toast,
    /// and the form keeps everything for a retry.
    enum SubmitOutcome: Equatable {
        case written
        case failed
        case ignored
    }

    let budgetId: String

    /// The two screens of the comparison: the balances typed, then what they say about the month.
    enum Step: Equatable {
        case accounts
        case comparison
    }

    private(set) var step = Step.accounts

    /// What finishing writes to « Mon patrimoine »: the accounts I finish with are the ones
    /// followed, with no balance (PUL-391 CA9). The twin of the web `planAccountLinks`.
    struct LinkPlan: Equatable {
        /// Accounts picked here that were not followed yet.
        var links: [String] = []
        /// Followed accounts that no row holds any more.
        var unlinks: [String] = []

        var isEmpty: Bool { links.isEmpty && unlinks.isEmpty }
    }

    /// My accounts and what I owe in the user's currency, followed or not. `nil` when
    /// « Mon patrimoine » is off or unread: every row is a free one and finishing writes nothing there.
    @ObservationIgnored private let ownAccounts: [Asset]?
    /// The « Mon patrimoine » item behind a row; a row missing here is a free one.
    private(set) var assetIds: [AccountReconciliation.Account.ID: String] {
        didSet { forgetOverridesOnHoldersChange() }
    }

    @ObservationIgnored private let createTransaction: @Sendable (TransactionCreate) async throws -> Transaction
    @ObservationIgnored private let onAdjustmentCreated: @MainActor (Transaction) -> Void
    @ObservationIgnored private let onCompleted: @MainActor (AccountReconciliation.Completion) -> Void
    @ObservationIgnored let now: () -> Date

    /// The separated accounts « Choisir » offers, with the value they have now. Empty with
    /// « Mon patrimoine » off or unread.
    private(set) var separatedAccounts: [Asset]
    /// What the user chose by hand in « Choisir » or « Oui, le retirer », per account: it wins over the rows
    /// until the account holding it starts or stops being compared (PUL-388).
    private var manualChoice: [String: Bool] = [:]
    /// The accounts compared at the last change, to see which ones entered or left.
    @ObservationIgnored private var comparedHolders: Set<String> = []
    /// The balance rows of « Ce que j'ai » with an amount: « sur ce compte » or « sur un de ces comptes ».
    var balanceRowCount: Int {
        accounts.filter { account in
            guard !account.isOwed, case .valid = account.amount else { return false }
            return true
        }.count
    }
    /// The year of the compared month: an earlier month of another year says its year.
    @ObservationIgnored let comparedYear: Int?
    /// What is left to point on the separated accounts before the compared month, newest first (PUL-388).
    private(set) var earlier: [EarlierSeparatedMonth] = []

    init(
        budgetId: String,
        entryName: String,
        createTransaction: @escaping @Sendable (TransactionCreate) async throws -> Transaction,
        onAdjustmentCreated: @escaping @MainActor (Transaction) -> Void,
        onCompleted: @escaping @MainActor (AccountReconciliation.Completion) -> Void,
        netWorthAccounts: [Asset]? = nil,
        separatedAccounts: [Asset] = [],
        freeAccounts: [ReconcileFreeAccountsStore.Entry] = [],
        restoring draft: Draft? = nil,
        comparedYear: Int? = nil,
        now: @escaping () -> Date = Date.init
    ) {
        self.budgetId = budgetId
        self.comparedYear = comparedYear
        self.separatedAccounts = separatedAccounts
        // The accounts followed so far open the sheet, one row each, then the free rows of last time.
        let seeded = (netWorthAccounts ?? []).filter(\.inPulpe).map {
            (account: AccountReconciliation.Account(label: $0.name, isOwed: $0.direction == .owe), asset: $0)
        }
        let remembered = freeAccounts.map { AccountReconciliation.Account(label: $0.name, isOwed: $0.isOwed) }
        self.ownAccounts = netWorthAccounts
        if let draft, draft.budgetId == budgetId {
            self.accounts = draft.accounts
            // An item deleted or archived during the lock comes back as a free row with its name,
            // side and amount, so the save never names a gone item. Unread, nothing is known gone.
            let offered = netWorthAccounts.map { Set($0.map(\.id)) }
            self.assetIds = draft.assetIds.filter { offered?.contains($0.value) ?? true }
            // The choices come back without the list, which a failed read after the unlock leaves empty.
            manualChoice = draft.separatedChoices
        } else {
            let rows = seeded.map(\.account) + remembered
            self.accounts = rows.isEmpty ? [AccountReconciliation.Account()] : rows
            self.assetIds = Dictionary(uniqueKeysWithValues: seeded.map { ($0.account.id, $0.asset.id) })
        }
        self.entryName = entryName
        self.createTransaction = createTransaction
        self.onAdjustmentCreated = onAdjustmentCreated
        self.onCompleted = onCompleted
        self.now = now
        comparedHolders = Set(comparedAssetIds)
    }

    // MARK: - Accounts

    var totalCents: Int? { AccountReconciliation.totalCents(of: accounts) }

    var total: Decimal? { totalCents.map(AccountReconciliation.amount(cents:)) }

    /// Any balance typed, read or not: « 12. » has no total yet and is still worth keeping.
    var hasTypedBalance: Bool { accounts.contains { $0.amount != .blank } }

    /// What I have, below zero when my accounts are overdrawn, and what I owe; the total is the first minus the second.
    var haveCents: Int { cents(owed: false) }
    var oweCents: Int { cents(owed: true) }
    var hasOwedRow: Bool { accounts.contains(where: \.isOwed) }

    private func cents(owed: Bool) -> Int {
        accounts.filter { $0.isOwed == owed }.reduce(0) { sum, account in
            guard case .valid(let cents) = account.amount else { return sum }
            return owed ? sum - cents : sum + cents
        }
    }

    // MARK: - Steps

    /// Compare waits for a total: an unreadable amount or nothing typed keeps step 1. New balances start
    /// a new comparison: the suggestions show again, unchecked, and nothing is struck through.
    func compare() {
        guard totalCents != nil else { return }
        step = .comparison
        isDismissed = false
        beforeChecks = nil
        checkedSuggestions = []
    }

    func editAccounts() {
        step = .accounts
    }

    /// « Ajouter ce que je dois » on step 2: back to the balances with a new « Je dois » row whose
    /// name step 1 focuses. Once: a second tap finds step 1 and adds nothing.
    func addOwedRowFromComparison() {
        guard step == .comparison, !isSubmitting, !isChecking else { return }
        rowToFocus = addFreeAccount(isOwed: true)
        step = .accounts
    }

    /// The row step 1 focuses as it shows, handed out once.
    @ObservationIgnored private var rowToFocus: AccountReconciliation.Account.ID?

    func takeRowToFocus() -> AccountReconciliation.Account.ID? {
        defer { rowToFocus = nil }
        return rowToFocus
    }

    // MARK: - Mon patrimoine

    var linksToNetWorth: Bool { ownAccounts != nil }

    /// Whether an account read at opening was already followed; `nil` when none was read. The opening
    /// snapshot: finishing writes the follow plan to the store, never to this list.
    var followedBefore: Bool? { ownAccounts.map { $0.contains(where: \.inPulpe) } }

    /// The item behind a row, whose side is fixed and whose last value is shown as its hint.
    func asset(id: AccountReconciliation.Account.ID) -> Asset? {
        guard let assetId = assetIds[id] else { return nil }
        return ownAccounts?.first { $0.id == assetId }
    }

    /// What the add sheet offers: never one already in the list, nor one a saving prévision of
    /// the month feeds (its balance follows from the month, not from what I type).
    func addableAssets(excluding fedAssetIds: Set<String>) -> [Asset] {
        let taken = Set(assetIds.values).union(fedAssetIds)
        return (ownAccounts ?? []).filter { !taken.contains($0.id) }
    }

    /// The free rows to remember for next time: names and sides.
    var freeAccountEntries: [ReconcileFreeAccountsStore.Entry] {
        accounts.filter { assetIds[$0.id] == nil }.compactMap {
            let name = String($0.label.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))
            return name.isEmpty ? nil : .init(name: name, isOwed: $0.isOwed)
        }
    }

    var linkPlan: LinkPlan {
        guard let ownAccounts else { return LinkPlan() }
        var plan = LinkPlan()
        let picked = accounts.compactMap { assetIds[$0.id] }
        let followed = ownAccounts.filter(\.inPulpe).map(\.id)
        plan.links = picked.filter { !followed.contains($0) }
        plan.unlinks = followed.filter { !picked.contains($0) }
        return plan
    }

    /// Both adds return the new row's id so the step can focus it.
    @discardableResult
    func addAsset(_ asset: Asset) -> AccountReconciliation.Account.ID {
        let account = AccountReconciliation.Account(label: asset.name, isOwed: asset.direction == .owe)
        accounts.append(account)
        assetIds[account.id] = asset.id
        return account.id
    }

    @discardableResult
    func addFreeAccount(isOwed: Bool) -> AccountReconciliation.Account.ID {
        let account = AccountReconciliation.Account(isOwed: isOwed)
        accounts.append(account)
        return account.id
    }

    /// Removing only takes the row out of this comparison; a followed item stops being followed
    /// when I finish, as it always did, and is never archived or edited.
    func removeAccount(id: AccountReconciliation.Account.ID) {
        accounts.removeAll { $0.id == id }
        assetIds[id] = nil
    }

    func hasInvalidAmount(id: AccountReconciliation.Account.ID) -> Bool {
        accounts.first { $0.id == id }?.amount == .invalid
    }

    /// The accounts chosen in this comparison, as « Choisir » lists them: one archived or put back in
    /// the budget since drops out.
    var chosenSeparated: [Asset] { separatedAccounts.filter { chosenSeparatedIds.contains($0.id) } }

    func toggleSeparated(id: String) {
        manualChoice[id] = !chosenSeparatedIds.contains(id)
    }

    /// « Oui, le retirer »: the account the gap is worth is chosen, then the values are read as after « Choisir ».
    func take(id: String, reloadSeparated: () async -> [Asset]?) async {
        guard !isBusy else { return }
        manualChoice[id] = true
        await reloadSeparatedValues(using: reloadSeparated)
    }

    func updateSeparated(_ accounts: [Asset]) {
        separatedAccounts = accounts
    }

    // MARK: - Comparison

    /// One check at a time, from the tap that fills its circle to the store's answer.
    private(set) var isChecking = false
    /// « Aucune … ne correspond » was tapped in this comparison.
    private(set) var isDismissed = false
    /// The figures at this comparison's first check: « trouvés » counts from the compared one, and the
    /// checked balance is struck through once a check of this month moves it. Another total clears
    /// only `compared`: the next check counts « trouvés » again from the figure it sees.
    struct BeforeChecks: Equatable {
        let compared: Decimal?
        let realized: Decimal
    }

    private(set) var beforeChecks: BeforeChecks?
    /// Checked in this comparison: the « Voir les autres » list keeps their check.
    private(set) var checkedSuggestions: [Suggestion] = []

    /// The tap: the circle fills before the request leaves, so from here nothing may end the
    /// comparison. `false` while another check, a write or the completion is out.
    func beginCheck() -> Bool {
        guard !isBusy, !isCompleted else { return false }
        isChecking = true
        return true
    }

    /// Sends the check `beginCheck()` started through the screen that opened me: the month's items move
    /// the balance the screen already reads. `false` when refused.
    func check(
        _ suggestion: Suggestion, realizedBalance: Decimal,
        reloadSeparated: () async -> [Asset]? = { nil },
        reloadEarlier: () async -> [EarlierSeparatedMonth]? = { nil },
        using toggle: () async -> Bool
    ) async -> Bool {
        guard isChecking else { return false }
        defer { isChecking = false }
        let comparedBefore = bankBreakdown(realizedBalance: realizedBalance)?.compared ?? realizedBalance
        guard await toggle() else { return false }
        await reloadSeparatedValues(using: reloadSeparated)
        if suggestion.earlierMonth != nil {
            forgetEarlier(suggestion.target)
            await loadEarlier(using: reloadEarlier)
        }
        if beforeChecks?.compared == nil {
            beforeChecks = BeforeChecks(compared: comparedBefore, realized: beforeChecks?.realized ?? realizedBalance)
        }
        checkedSuggestions.append(suggestion)
        return true
    }

    /// A pointing can move a chosen account, and one made while nothing was chosen moved it unseen, so
    /// the values are read again after each pointing and when « Choisir » closes. A failed read keeps the
    /// old values and blocks the write until one succeeds, or a pointed amount would count twice.
    func reloadSeparatedValues(using reload: () async -> [Asset]?) async {
        guard !chosenSeparated.isEmpty else { return }
        isReloadingSeparated = true
        defer { isReloadingSeparated = false }
        if let reloaded = await reload() {
            updateSeparated(reloaded)
            isSeparatedReloadFailed = false
        } else {
            isSeparatedReloadFailed = true
        }
    }

    /// Read at opening and after an earlier pointing. Nothing is asked without a separated account, and a
    /// failed read keeps what was shown: the month's own items still compare.
    func loadEarlier(using load: () async -> [EarlierSeparatedMonth]?) async {
        guard !separatedAccounts.isEmpty, let months = await load() else { return }
        earlier = months
    }

    /// A pointed item leaves the list at once, before the read that confirms it.
    private func forgetEarlier(_ target: Suggestion.Target) {
        let pointed: (line: String?, transaction: String?) = switch target {
        case .budgetLine(let line): (line.id, nil)
        case .transaction(let transaction): (nil, transaction.id)
        }
        earlier = earlier.map { month in
            EarlierSeparatedMonth(
                budgetId: month.budgetId, month: month.month, year: month.year,
                separatedAccounts: month.separatedAccounts.map { section in
                    SeparatedAccountMovements(
                        accountId: section.accountId, accountName: section.accountName,
                        budgetLines: section.budgetLines.filter { $0.id != pointed.line },
                        transactions: section.transactions.filter { $0.id != pointed.transaction }
                    )
                }
            )
        }
    }

    private(set) var isSeparatedReloadFailed = false
    /// A read of the chosen accounts is out: the gap is one read behind until it answers.
    private(set) var isReloadingSeparated = false

    /// The values shown may be one pointing behind. Nothing to fix once no account is chosen.
    var hasStaleSeparatedValues: Bool { isSeparatedReloadFailed && !chosenSeparated.isEmpty }

    /// A pointing, a write or a read of the chosen accounts is out. A second one would race it: a read
    /// started before a pointing could answer last with the values from before it, and the first read
    /// to answer would turn « Noter l'écart » back on while the other still runs.
    var isBusy: Bool { isChecking || isSubmitting || isReloadingSeparated }

    func dismissSuggestions() {
        isDismissed = true
    }

    /// « Retirer « Je dois … » »: I check card purchases when the bill is paid, so what I owe leaves
    /// the comparison, as « Retirer » does on each row.
    func removeOwedRows() {
        let totalBefore = totalCents
        for account in accounts where account.isOwed {
            removeAccount(id: account.id)
        }
        // Another total: « trouvés » counted from the old one.
        if totalCents != totalBefore { forgetComparedBeforeChecks() }
        // Nothing typed is left to compare: back to the balances.
        if totalCents == nil { step = .accounts }
    }

    /// The balance must be read from the month this flow opened on: a refresh can load
    /// another one under the sheet, and its balance never meets a draft aimed at this budget.
    func canSubmitAdjustment(realizedBalance: Decimal, of loadedBudgetId: String) -> Bool {
        guard canFinish(of: loadedBudgetId), !hasStaleSeparatedValues, !isReloadingSeparated else { return false }
        return adjustmentPayload(realizedBalance: realizedBalance) != nil
    }

    /// The flow's one write, « Écart avec mes comptes », checked and free. On success the entry
    /// goes to the month's own store before anything else, so the checked balance moves to the
    /// accounts total at once; nothing after the create can turn it back into a failure.
    func submitAdjustment(realizedBalance: Decimal, of loadedBudgetId: String) async -> SubmitOutcome {
        guard canSubmitAdjustment(realizedBalance: realizedBalance, of: loadedBudgetId),
              let payload = adjustmentPayload(realizedBalance: realizedBalance)
        else { return .ignored }

        isSubmitting = true
        defer { isSubmitting = false }
        do {
            let transaction = try await createTransaction(payload)
            isCompleted = true
            onAdjustmentCreated(transaction)
            onCompleted(payload.kind == .income ? .income : .expense)
            return .written
        } catch {
            return .failed
        }
    }

    /// A write or a check already out ends nothing a second time.
    func canFinish(of loadedBudgetId: String) -> Bool {
        loadedBudgetId == budgetId && !isSubmitting && !isChecking && !isCompleted
    }

    /// « Terminer » and « Laisser comme ça »: nothing written, one completion.
    func finishWithoutEntry(of loadedBudgetId: String) -> Bool {
        guard canFinish(of: loadedBudgetId) else { return false }
        isCompleted = true
        onCompleted(.upToDate)
        return true
    }

    /// Another loaded month leaves the draft nothing to write against, so the sheet closes —
    /// once no write is in flight: one already out keeps its month and stays the only request.
    func shouldClose(loadedBudgetId: String) -> Bool {
        loadedBudgetId != budgetId && !isSubmitting
    }

    private func adjustmentPayload(realizedBalance: Decimal) -> TransactionCreate? {
        guard let verdict = verdict(realizedBalance: realizedBalance),
              let payload = AccountReconciliation.adjustmentPayload(
                  budgetId: budgetId, label: entryName, verdict: verdict, now: now()
              ),
              !payload.name.isEmpty
        else { return nil }
        return payload
    }
}

extension ReconcileAccountsFlow {
    /// The ones chosen in this comparison: those held on an account compared by a row with a valid amount
    /// (PUL-388), unless the user chose otherwise by hand. Kept by the lock-time draft and by nothing else (CA6).
    var chosenSeparatedIds: Set<String> {
        let held = Set(AccountSides.accountsHeldOn(separatedAccounts, holdingIds: comparedAssetIds).map(\.id))
        return Set(separatedAccounts.map(\.id).filter { manualChoice[$0] ?? held.contains($0) })
    }

    // MARK: - Draft

    /// Everything typed so far, to reopen on after a lock rebuilt the screen.
    struct Draft: Equatable {
        let budgetId: String
        let accounts: [AccountReconciliation.Account]
        let assetIds: [AccountReconciliation.Account.ID: String]
        /// Each separated account checked or not, by id.
        var separatedChoices: [String: Bool] = [:]
    }

    /// `nil` once finished: a completed reconciliation leaves nothing to reopen.
    var draft: Draft? {
        guard !isCompleted else { return nil }
        // A choice restored before the list was read again is in `manualChoice` only.
        let chosen = chosenSeparatedIds
        var choices = manualChoice
        for account in separatedAccounts { choices[account.id] = chosen.contains(account.id) }
        return Draft(budgetId: budgetId, accounts: accounts, assetIds: assetIds, separatedChoices: choices)
    }
}

private extension ReconcileAccountsFlow {
    /// An account starts or stops being compared: the accounts it holds follow the rows again.
    private func forgetOverridesOnHoldersChange() {
        let now = Set(comparedAssetIds)
        let changed = Array(now.symmetricDifference(comparedHolders))
        comparedHolders = now
        for account in AccountSides.accountsHeldOn(separatedAccounts, holdingIds: changed) {
            manualChoice[account.id] = nil
        }
    }

    private var comparedAssetIds: [String] {
        accounts.compactMap { account in
            guard case .valid = account.amount else { return nil }
            return assetIds[account.id]
        }
    }

    /// The checked balance before the first check still stands; only the « trouvés » reference goes.
    func forgetComparedBeforeChecks() {
        beforeChecks = beforeChecks.map { BeforeChecks(compared: nil, realized: $0.realized) }
    }
}
