import SwiftUI

// MARK: - Dashboard

extension CurrentMonthView {
    /// The first month of an account that has not recorded anything: « À faire » offers the
    /// first expense and the prévisions already gone through.
    var isFirstMonthStart: Bool {
        FirstTransactionTracker.shared.isAwaitingFirstTransaction && store.transactions.isEmpty
            && Self.isFirstMonth(store.budget, among: budgetListStore.budgets)
    }

    /// No budget before this one; a month prepared ahead does not end the first month. `false` until
    /// the list has this month, so an older account never sees the invitation flash in.
    static func isFirstMonth(_ budget: Budget?, among budgets: [BudgetSparse]) -> Bool {
        guard let budget, budgets.contains(where: { $0.id == budget.id }) else { return false }
        return ReportWording.sourceMonth(before: budget.month, year: budget.year, among: budgets) == nil
    }

    var dashboardContent: some View {
        // Pinned to the width offered, read before anything inside is laid out: nothing can
        // widen the page and let it pan sideways (#704). Neither `containerRelativeFrame` nor
        // a width kept in state: both held the open iPhone Duo's width once it closed.
        GeometryReader { geometry in
            ScrollView {
                VStack(alignment: .leading, spacing: DesignTokens.HomeHero.todoGap) {
                    heroCard()
                    dashboardDetails
                }
                .animation(DesignTokens.Animation.smoothEaseOut, value: conditionalBlocksState)
                .frame(width: geometry.size.width)
            }
            .refreshable { await store.forceRefresh() }
            .scrollBounceBehavior(.basedOnSize)
        }
    }

    /// The open iPhone Duo: where the month ends stays in view on the left and moves with each
    /// pointing on the right.
    var dashboardPanes: some View {
        HomePanes { pane in
            heroCard(pane: pane)
        } details: {
            GeometryReader { geometry in
                ScrollView {
                    dashboardDetails
                        .padding(.top, DesignTokens.HomeHero.topInset)
                        .animation(DesignTokens.Animation.smoothEaseOut, value: conditionalBlocksState)
                        .frame(width: geometry.size.width)
                }
                .refreshable { await store.forceRefresh() }
            }
        }
    }

    private func heroCard(pane: HomeHeroPane? = nil) -> some View {
        HomeHeroCard(
            metrics: store.metrics,
            fallbackPlannedBalance: store.plannedRemaining,
            trajectory: store.balanceTrajectory,
            isSettling: store.isSettling,
            hasOverrunForecasts: !store.driftLines.isEmpty,
            onCover: requestSavingsWithdrawal == nil ? nil : { coverWithSavings() },
            onTapCalculation: { activeSheet = .calculation },
            pane: pane.map { ($0, NavTitle(title: navTitle?.title ?? "", caption: navTitle?.caption)) }
        )
        .staggeredEntrance(isVisible: hasAppeared, index: 0)
    }

    /// « Couvrir avec mon épargne », shown by the hero only while the month is short: the
    /// month's page opens with the withdrawal prefilled at what is missing. The Home month is
    /// always the current one, so the budget page's « current or future » gate holds here.
    private func coverWithSavings() {
        guard let budget = store.budget, store.metrics.remaining < 0 else { return }
        requestSavingsWithdrawal?(SavingsWithdrawalRequest(
            budgetId: budget.id,
            month: budget.month,
            year: budget.year,
            amount: abs(store.metrics.remaining),
            inputCurrency: userSettingsStore.currency,
            source: nil
        ))
    }

    private var dashboardDetails: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
            if isFirstMonthStart {
                HomeStartCard(
                    uncheckedNames: store.allUncheckedItems.map(\.name),
                    onAddFirstExpense: { activeSheet = .addTransaction(.activationPrompt) },
                    onPoint: { appState.pushOnActiveStack(CurrentMonthDestination.toPoint) }
                )
                .staggeredEntrance(isVisible: hasAppeared, index: 1)
            } else {
                HomeTodoCard(
                    onPoint: { appState.pushOnActiveStack(CurrentMonthDestination.toPoint) },
                    onPointItem: pointItem,
                    onOpenItem: openItem,
                    onCatchUp: { navigateToBudget = true }
                )
                .staggeredEntrance(isVisible: hasAppeared, index: 1)
            }

            // The first-day board (V2 `Accueil-debut`) has no block here: an empty one adds nothing.
            if !store.transactions.isEmpty {
                RecentMovementsSection(
                    transactions: store.transactions,
                    budgetLines: store.budgetLines,
                    syncingTransactionIds: store.syncingTransactionIds,
                    onToggle: pointTransaction,
                    onEdit: editTransaction,
                    onViewAll: { appState.pushOnActiveStack(CurrentMonthDestination.movements) }
                )
                .staggeredEntrance(isVisible: hasAppeared, index: 2)
            }
        }
        // The cards' rail (V2 `.kb`): 16pt from the screen's edges, under a hero that spans it.
        .padding(.horizontal, DesignTokens.Spacing.lg)
        .padding(.bottom, DesignTokens.Spacing.lg)
    }

    private func pointItem(_ item: CurrentMonthStore.CheckableItem) {
        Task {
            ProductTips.checking.invalidate(reason: .actionPerformed)
            if await store.point(item, toasts: toastManager) { await maybePrimeReminders() }
        }
    }

    private func openItem(_ item: CurrentMonthStore.CheckableItem) {
        switch item {
        case .transaction(let transaction, _): editTransaction(transaction)
        case .budgetLine(let line, _): appState.pushOnActiveStack(BudgetDestination.details(budgetId: line.budgetId))
        }
    }

    private func pointTransaction(_ transaction: Transaction) {
        Task {
            ProductTips.checking.invalidate(reason: .actionPerformed)
            let wasUnpointed = !transaction.isChecked
            let didSucceed = await store.togglePointing(of: transaction, toasts: toastManager)
            if didSucceed, wasUnpointed { await maybePrimeReminders() }
        }
    }
}
