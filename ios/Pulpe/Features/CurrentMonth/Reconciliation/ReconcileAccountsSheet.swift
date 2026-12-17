import SwiftUI

/// What the sheet reads to check an item: the month's movements and prévisions and the caller's own
/// toggle, which reports whether the server took it.
struct ReconciliationChecking {
    let items: [CurrentMonthStore.CheckableItem]
    let transactions: [Transaction]
    let budgetLines: [BudgetLine]
    let syncingTransactionIds: Set<String>
    let syncingBudgetLineIds: Set<String>
    /// The month's movements of each separated account: the ones of the accounts chosen in the comparison are offered.
    var separatedSections: [SeparatedAccountMovements] = []
    let toggle: @MainActor (CurrentMonthStore.CheckableItem) async -> Bool
    /// Points an item of an earlier month, which no screen of the loaded month holds (PUL-388). Throws what
    /// the server refused with.
    var toggleEarlier: @MainActor (ReconcileAccountsFlow.Suggestion.Target) async throws -> Void = Self.toggleOnServer

    @MainActor
    func check(_ target: ReconcileAccountsFlow.Suggestion.Target) async -> Bool {
        // A toggle flips the state it is given: the suggestion's copy is the one from the first tap, so an
        // uncheck must hand over the item as the page holds it now.
        switch target {
        case .transaction(let transaction):
            let current = (transactions + separatedSections.flatMap(\.transactions)).first { $0.id == transaction.id }
            return await toggle(.transaction(current ?? transaction))
        case .budgetLine(let line):
            let current = (budgetLines + separatedSections.flatMap(\.budgetLines)).first { $0.id == line.id }
            return await toggle(.budgetLine(current ?? line))
        }
    }

    @MainActor
    func check(_ suggestion: ReconcileAccountsFlow.Suggestion) async throws -> Bool {
        guard suggestion.earlierMonth != nil else { return await check(suggestion.target) }
        try await toggleEarlier(suggestion.target)
        // No store holds that month: its cached detail would show the item unpointed for the next 30 s.
        BudgetDetailCache.shared.invalidateAll()
        return true
    }

    @MainActor
    private static func toggleOnServer(_ target: ReconcileAccountsFlow.Suggestion.Target) async throws {
        switch target {
        case .transaction(let transaction): _ = try await TransactionService.shared.toggleCheck(id: transaction.id)
        case .budgetLine(let line): _ = try await BudgetLineService.shared.toggleCheck(id: line.id)
        }
    }

    /// Items a saving prévision of the month feeds: their balance follows from the month, so the
    /// add sheet never offers them. An expense prévision linked to an item does not hide it.
    var savingAssetIds: Set<String> {
        Set(budgetLines.filter { $0.kind == .saving }.compactMap(\.assetId))
    }
}

/// « Comparer avec mes comptes » (PUL-351, V2): one sheet. Step 1 takes the balances typed by the
/// user (`ReconcileAccountsStepView`); step 2 compares them with Pulpe and walks the gap to a check,
/// one noted « Écart avec mes comptes » or nothing (`ReconcileCompareStepView`). Every input lives in
/// `flow`, owned here, so closing discards it and writes nothing. Whatever is left unfinished goes to
/// `onLeave`, whose owner decides whether it outlives the sheet.
struct ReconcileAccountsSheet: View {
    /// The loaded month, read again on every render.
    struct Month {
        let budgetId: String
        /// The compared month's year: an earlier month of another year says its year.
        var year: Int?
        let realizedMetrics: BudgetFormulas.RealizedMetrics
        /// « Disponible à dépenser » now.
        let available: Decimal
        /// A pointing not yet confirmed: its rollback would move the balance under a
        /// verdict already acted on, so the actions wait for it.
        var hasPointingInFlight = false
    }

    let month: Month
    let checking: ReconciliationChecking
    /// What the sheet leaves behind when it goes away: `nil` once finished.
    var onLeave: (@MainActor (ReconcileAccountsFlow.Draft?) -> Void)?

    @Environment(\.dismiss) private var dismiss
    @Environment(UserSettingsStore.self) private var userSettingsStore
    @Environment(AssetStore.self) private var assetStore
    @Environment(ToastManager.self) private var toastManager
    @State private var flow: ReconcileAccountsFlow
    /// The guide page, shown instead of the form while set; `nil` shows the form.
    @State private var guideSource: ReconcileGuideSource?
    @AppStorage(ReconcileGuideGate.storageKey) private var hasSeenGuide = false
    /// The comparison's last page, shown once on this device to someone who followed an account (PUL-394).
    @State private var showsValuesNotice = false
    @AppStorage(ReconcileValuesNoticeGate.storageKey) private var hasSeenValuesNotice = false

    init(
        month: Month,
        checking: ReconciliationChecking,
        dependencies: AddTransactionDependencies = .live,
        accountChoices: AccountChoices? = nil,
        isSeparatedReadFailed: Bool = false,
        freeAccounts: [ReconcileFreeAccountsStore.Entry] = ReconcileFreeAccountsStore.shared.entries,
        restoring draft: ReconcileAccountsFlow.Draft? = nil,
        onLeave: (@MainActor (ReconcileAccountsFlow.Draft?) -> Void)? = nil,
        onAdjustmentCreated: @escaping @MainActor (Transaction) -> Void
    ) {
        self.month = month
        self.checking = checking
        self.onLeave = onLeave
        let hasSeenGuide = UserDefaults.standard.bool(forKey: ReconcileGuideGate.storageKey)
        _guideSource = State(initialValue: ReconcileGuideGate.shouldPresent(hasSeen: hasSeenGuide) ? .auto : nil)
        _flow = State(initialValue: ReconcileAccountsFlow(
            budgetId: month.budgetId,
            entryName: AppLocale.string("Écart avec mes comptes"),
            createTransaction: dependencies.createTransaction,
            onAdjustmentCreated: onAdjustmentCreated,
            onCompleted: { completion in
                AnalyticsService.shared.capture(
                    .accountReconciliationCompleted,
                    properties: completion.analyticsProperties
                )
            },
            netWorthAccounts: accountChoices.map { $0.own + $0.owe },
            separatedAccounts: accountChoices?.separated ?? [],
            isSeparatedReadFailed: isSeparatedReadFailed,
            freeAccounts: freeAccounts,
            restoring: draft,
            comparedYear: month.year
        ))
    }

    private var currency: SupportedCurrency { userSettingsStore.currency }

    @ViewBuilder private var currentStep: some View {
        switch flow.step {
        case .accounts:
            ReconcileAccountsStepView(
                flow: flow, currency: currency, fedAssetIds: checking.savingAssetIds
            )
        case .comparison:
            ReconcileCompareStepView(
                flow: flow, month: month, checking: checking, currency: currency, close: endComparison
            )
        }
    }

    var body: some View {
        NavigationStack {
            if let guideSource {
                ReconcileGuideView(source: guideSource, currency: currency) { _ in
                    hasSeenGuide = true
                    self.guideSource = nil
                }
                // No bar title: the guide's own title says it, and « Passer » leaves no room for this long one
                .navigationBarTitleDisplayMode(.inline)
            } else if showsValuesNotice {
                ReconcileValuesNoticeView(hasDefaultAccount: userSettingsStore.defaultAccountId != nil) { dismiss() }
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { comparisonTitle }
            } else {
                currentStep
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        comparisonTitle
                        ToolbarItem(placement: .cancellationAction) {
                            leadingButton.disabled(flow.isSubmitting || flow.isChecking)
                        }
                        ToolbarItem(placement: .topBarTrailing) {
                            Button { guideSource = .help } label: {
                                Image(systemName: "questionmark.circle")
                            }
                            .disabled(flow.isSubmitting || flow.isChecking)
                            .accessibilityLabel(AppLocale.string("Revoir le guide"))
                            .accessibilityIdentifier("reconcileGuideHelp")
                        }
                    }
            }
        }
        .standardSheetPresentation()
        // Nothing leaves the sheet while a write or a check is in flight, nor by a swipe once a balance is
        // typed: a swipe meant to lower the keyboard would throw them away. The close button still leaves.
        .interactiveDismissDisabled(
            flow.isSubmitting || flow.isChecking || (flow.hasTypedBalance && !showsValuesNotice) || guideSource == .help
        )
        .onChange(of: flow.shouldClose(loadedBudgetId: month.budgetId)) { _, shouldClose in
            if shouldClose { dismiss() }
        }
        .task { await flow.loadEarlier(using: ReconcileEarlierMovements.read(budgetId: month.budgetId)) }
        .onDisappear { onLeave?(flow.draft) }
        .appliesAccountLinks(of: flow)
        .suppressesTips()
        // The compare step is replaced by the notice in the same update as its own success trigger: it never plays.
        .sensoryFeedback(.success, trigger: showsValuesNotice) { _, shown in shown }
    }

    private var comparisonTitle: some ToolbarContent {
        ToolbarItem(placement: .principal) {
            // Scaled, then wrapped: the long name never ends in an ellipsis.
            Text("Comparer avec mes comptes")
                .font(PulpeTypography.headline)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(DesignTokens.TextScale.compact)
                .accessibilityAddTraits(.isHeader)
        }
    }

    /// A finished comparison closes the sheet, or, the first time for someone who followed an account,
    /// first shows the page saying the values no longer move. A page, never a sheet presented while this one closes.
    private func endComparison() {
        switch ReconcileValuesNoticeGate.outcome(hasSeen: hasSeenValuesNotice, followedBefore: flow.followedBefore) {
        case .show:
            hasSeenValuesNotice = true
            showsValuesNotice = true
            // The notice keeps the sheet open until « Compris »: an app lock there must not drop the plan.
            Task { await flow.applyAccountLinks(into: assetStore, toastManager: toastManager) }
        case .mark:
            hasSeenValuesNotice = true
            dismiss()
        case .none:
            dismiss()
        }
    }

    /// Step 1 closes the sheet; step 2 goes back to the balances.
    @ViewBuilder private var leadingButton: some View {
        if flow.step == .accounts {
            SheetCloseButton()
        } else {
            Button { flow.editAccounts() } label: { Image(systemName: "chevron.left") }
                .accessibilityLabel(AppLocale.string("Retour"))
                .accessibilityIdentifier("reconcileBackToAccounts")
        }
    }
}

#Preview("Comparer") {
    Color.clear
        .sheet(isPresented: .constant(true)) {
            ReconcileAccountsSheet(
                month: .init(
                    budgetId: "preview",
                    realizedMetrics: .init(
                        realizedIncome: 5200,
                        realizedExpenses: 2100.35,
                        realizedBalance: 3219.65,
                        checkedItemsCount: 12,
                        totalItemsCount: 18,
                        checkedSavingsAmount: 300
                    ),
                    available: 900
                ),
                checking: .init(
                    items: [], transactions: [], budgetLines: [],
                    syncingTransactionIds: [], syncingBudgetLineIds: [],
                    toggle: { _ in false }
                ),
                onAdjustmentCreated: { _ in }
            )
            .environment(ToastManager())
            .environment(UserSettingsStore())
            .environment(AssetStore())
            .environment(AppState())
        }
}
