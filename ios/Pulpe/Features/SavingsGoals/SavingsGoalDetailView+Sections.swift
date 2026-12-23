import SwiftUI

// MARK: - Ce mois-ci, À venir, Historique, menu

extension SavingsGoalDetailView {
    /// « Ce mois-ci »: the current month when it holds a prévision, the pace sentence,
    /// and the plan's button when the hero does not carry it. « Planifier … » fills an
    /// empty run ahead.
    @ViewBuilder
    func thisMonthCard(_ progress: SavingsGoalProgress, hero: GoalHeroPresentation) -> some View {
        let month = currentGoal.status == .active
            ? progress.months.first { $0.state == .current && !$0.lines.isEmpty }
            : nil
        // « Ajuster mon plan » sits in the hero's caption row; the card keeps the other buttons.
        let plan = adjustsFromHero(progress) ? nil : planButton(progress)
        let sentence = Self.paceSentence(hero, isPlanWhole: adjustsFromHero(progress))
        if GoalThisMonthCard.isRelevant(month: month, sentence: sentence, plan: plan) {
            GoalThisMonthCard(
                month: month,
                sentence: sentence,
                plan: plan,
                currency: currency,
                onOpenMonth: month.flatMap(budgetId).map { id in { openWithdrawal(id) } }
            )
        }
    }

    /// A whole plan: the bar's legend already reads the required pace (V2 `Objectif` draws no sentence).
    /// Without a deadline the legend has no pace, so the sentence stays the only place that says it.
    static func paceSentence(_ hero: GoalHeroPresentation, isPlanWhole: Bool) -> String? {
        isPlanWhole && hero.showsRequiredPace ? nil : hero.sentence
    }

    /// The month's budget when the app already holds it: this month's, or one of the list.
    private func budgetId(_ month: SavingsGoalPlanMonth) -> String? {
        if let budget = currentMonthStore.budget, budget.month == month.month, budget.year == month.year {
            return budget.id
        }
        return budgetListStore.budgets.first { $0.month == month.month && $0.year == month.year }?.id
    }

    /// « Planifier décembre à juin » when months ahead hold nothing; nil when the plan is whole.
    private func planTitle(_ progress: SavingsGoalProgress) -> String? {
        segments(progress).planTitle
    }

    /// The plan is whole and can be adjusted: the link goes beside the hero's caption (V2 `Objectif`).
    func adjustsFromHero(_ progress: SavingsGoalProgress) -> Bool {
        canAdjust(progress) && planTitle(progress) == nil
    }

    private func planButton(_ progress: SavingsGoalProgress) -> GoalThisMonthCard.PlanButton? {
        if canAdjust(progress) {
            // A whole plan has no title here: its link sits beside the hero's caption instead.
            return planTitle(progress).map { .init(title: $0, opensSimulator: true) { isSimulating = true } }
        }
        return Self.repairTitle(progress, status: currentGoal.status).map {
            .init(title: $0, opensSimulator: false) { showRecoveryRecap = true }
        }
    }

    /// The repair can write the current month alone, when no month ahead is left to plan.
    static func repairTitle(_ progress: SavingsGoalProgress, status: SavingsGoalStatus) -> String? {
        guard SavingsGoalDetailViewModel.canRepairPlan(progress, status: status) else { return nil }
        return GoalMonthByMonthPresentation.repairTitle(progress.months)
    }

    /// The months ahead with their total; a planned run opens the plan to adjust it.
    @ViewBuilder
    func upcomingSection(_ progress: SavingsGoalProgress) -> some View {
        let items = GoalUpcomingItem.items(
            segments: segments(progress).segments,
            planned: viewModel.plannedWithdrawals,
            planOnly: viewModel.planOnlyWithdrawals
        )
        let failed = viewModel.withdrawalsError != nil
        if !items.isEmpty || failed {
            let planned = items.compactMap { item -> Decimal? in
                if case .months(let segment) = item { segment.amount } else { nil }
            }
            GoalUpcomingSection(
                items: items,
                total: planned.isEmpty ? nil : planned.reduce(Decimal.zero, +),
                currency: currency,
                withdrawalsFailed: failed,
                onOpenRun: canAdjust(progress) ? { _ in isSimulating = true } : nil,
                onOpenBudget: openWithdrawal,
                onRetry: { Task { await viewModel.loadWithdrawals() } }
            )
        }
    }

    private func segments(_ progress: SavingsGoalProgress) -> GoalMonthByMonthPresentation {
        GoalMonthByMonthPresentation(months: progress.months, initialAmount: progress.initialAmount, currency: currency)
    }

    /// The closed months as runs with what they hold, each pointed run opening the whole story.
    /// With no pointed run to open it (a goal younger than a month, or withdrawals only), one row
    /// sums the story up instead.
    @ViewBuilder
    func historySection(_ progress: SavingsGoalProgress, isSettled: Bool) -> some View {
        let presentation = segments(progress)
        let past = presentation.segments.filter { $0.kind == .past }
        let history = GoalHistoryPresentation(
            progress: progress,
            withdrawals: viewModel.withdrawals,
            payDayOfMonth: userSettingsStore.payDayOfMonth
        )
        if past.contains(where: { $0.amount != nil }) {
            GoalUpcomingSection(
                title: AppLocale.string("Historique"),
                items: past.map(GoalUpcomingItem.months),
                total: presentation.historyTotal(isSettled: isSettled),
                currency: currency,
                identifier: "savingsGoalHistorySection",
                runLink: history.hasContent ? .history(currentGoal) : nil,
                runIdentifier: { $0.amount != nil ? "savingsGoalHistoryRow" : "savingsGoalPlanMonthRow" }
            )
        } else if history.hasContent {
            NavigationLink(value: SavingsGoalDestination.history(currentGoal)) {
                PulpeListRow(
                    title: AppLocale.string("Historique"),
                    subtitle: history.summary(currency: currency)
                ) { EmptyView() }
                .sensitiveAmount()
                .padding(.horizontal, DesignTokens.Spacing.lg)
                .pulpeSurfaceCard()
                .contentShape(Rectangle())
            }
            .plainPressedButtonStyle()
            .accessibilityIdentifier("savingsGoalHistoryRow")
        }
    }

    /// « Retraits » of a goal reached (V2 `Objectif-atteint`): its money is there to be spent, so taking
    /// some out leaves the menu for the page, and what already went out is listed under it.
    @ViewBuilder
    func withdrawalsSection(_ progress: SavingsGoalProgress) -> some View {
        if Self.showsWithdrawals(progress, status: currentGoal.status) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                SectionHeader(
                    title: AppLocale.string("Retraits"),
                    link: requestGoalWithdrawal.map { request in
                        (label: AppLocale.string("Faire un retrait"), action: { request(goal.id) })
                    },
                    linkAccessibilityIdentifier: "savingsGoalWithdrawalLink",
                    linkSystemImage: nil
                )
                if !viewModel.withdrawals.isEmpty {
                    VStack(spacing: DesignTokens.Spacing.none) {
                        ForEach(viewModel.withdrawals) { withdrawal in
                            if withdrawal.id != viewModel.withdrawals.first?.id {
                                Divider().overlay(Color.outlineVariant)
                            }
                            GoalRealizedWithdrawalRow(
                                withdrawal: withdrawal, currency: currency, onOpenBudget: openWithdrawal
                            )
                        }
                    }
                    .padding(.horizontal, DesignTokens.Spacing.lg)
                    .pulpeSurfaceCard()
                }
                Text("Un retrait baisse ton épargné, jamais ton rythme.")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .padding(.horizontal, DesignTokens.Spacing.xs)
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("savingsGoalWithdrawalsSection")
        }
    }

    static func showsWithdrawals(_ progress: SavingsGoalProgress, status: SavingsGoalStatus) -> Bool {
        status == .completed || (status == .active && progress.suggestCompletion == true)
    }

    /// Everything the goal itself can do, out of the reading path.
    @ViewBuilder
    var goalMenu: some View {
        let status = currentGoal.status
        Menu {
            Button("Modifier l'objectif", systemImage: "pencil") { editTarget = currentGoal }
                .accessibilityIdentifier("savingsGoalEditButton")
            if status == .active {
                Button("Mettre en pause", systemImage: "pause") { Task { await setStatus(.paused) } }
                    .disabled(viewModel.isMutatingStatus)
                    .accessibilityIdentifier("savingsGoalPauseButton")
            } else if status == .paused {
                Button("Reprendre", systemImage: "play") { Task { await setStatus(.active) } }
                    .disabled(viewModel.isMutatingStatus)
                    .accessibilityIdentifier("savingsGoalResumeButton")
            }
            if let requestGoalWithdrawal {
                Button("Faire un retrait", systemImage: "arrow.down") { requestGoalWithdrawal(goal.id) }
                    .accessibilityIdentifier("savingsGoalAddWithdrawalButton")
            }
            Divider()
            DeleteMenuButton(title: "Supprimer l'objectif") { showDeletion = true }
                .accessibilityIdentifier("savingsGoalDeleteButton")
        } label: {
            Label("Actions de l'objectif", systemImage: "ellipsis")
        }
        .pulpeMenuContent()
        .accessibilityIdentifier("savingsGoalMenuButton")
    }
}
