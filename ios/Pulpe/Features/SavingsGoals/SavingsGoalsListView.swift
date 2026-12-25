import SwiftUI

/// Lists the user's savings goals (PUL-12). Creating opens the form sheet from
/// here; a row now pushes the progression detail (PUL-8), which owns edit /
/// status / delete.
struct SavingsGoalsListView: View {
    /// The goal shown beside the list on the open iPhone Duo.
    var selectedGoalId: String?
    /// Set when a goal opens beside the list rather than on top of it.
    var onSelect: ((String) -> Void)?

    @Environment(SavingsGoalStore.self) private var store
    @Environment(UserSettingsStore.self) private var userSettingsStore
    @Environment(\.amountsHidden) private var amountsHidden
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var isCreatingGoal = false
    /// The « Pour commencer » preset the form opens with.
    @State private var presetName: String?

    // First-access intro (PUL-12): shown once, gated by `SavingsGoalsIntroGate`.
    @AppStorage(SavingsGoalsIntroGate.storageKey) private var hasSeenIntro = false
    @State private var showIntro = false
    @State private var pendingCreateAfterIntro = false

    var body: some View {
        Group {
            if store.isAwaitingFirstLoad {
                SavingsGoalsListSkeletonView()
            } else if store.hasError, let error = store.error {
                ErrorView(error: error) { await store.forceRefresh() }
                    .clearsFloatingAddButton()
            } else if store.goals.isEmpty {
                emptyState
            } else {
                goalList
            }
        }
        .pageTitleInHeader("Objectifs")
        .tabAccountItems(
            isShown: onSelect == nil && (store.isAwaitingFirstLoad || !store.goals.isEmpty),
            showsAmountsToggle: !store.goals.isEmpty
        )
        .pulpeBackground()
        .sheet(isPresented: $isCreatingGoal, onDismiss: clearPreset) {
            SavingsGoalFormSheet(
                goal: nil,
                userCurrency: userSettingsStore.currency,
                payDayOfMonth: userSettingsStore.payDayOfMonth,
                initialName: presetName,
                // Beside the list, the goal just created is the one to look at.
                onCreate: onSelect.map { select in { select($0.id) } }
            )
        }
        .fullScreenCover(
            isPresented: $showIntro,
            onDismiss: {
                // Present the create form only after the cover has fully dismissed:
                // presenting a sheet while the cover animates out drops it on iOS.
                if pendingCreateAfterIntro {
                    pendingCreateAfterIntro = false
                    isCreatingGoal = true
                }
            },
            content: {
                SavingsGoalsIntroCover(currency: userSettingsStore.currency) { createGoal in
                    hasSeenIntro = true
                    pendingCreateAfterIntro = createGoal
                    showIntro = false
                }
            }
        )
        .onAppear {
            if SavingsGoalsIntroGate.shouldPresentIntro(hasSeen: hasSeenIntro) {
                showIntro = true
            }
        }
        .task { await store.loadIfNeeded() }
        .task(id: store.goals) { await store.refreshProgress() }
        .onChange(of: store.budgetMutationVersion) {
            Task { await store.refreshProgress() }
        }
        .trackScreen(AnalyticsScreen.savingsGoalsList)
    }

    // MARK: - Empty state

    private var emptyState: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                header
                EmptyStateCard(
                    systemImage: "target",
                    title: AppLocale.string("Fixe ton premier objectif"),
                    message: AppLocale.string("Suis tes projets d'épargne long terme, sans recalculer à la main."),
                    actionTitle: AppLocale.string("Créer un objectif")
                ) { createGoal() }
                .padding(.horizontal, DesignTokens.Spacing.lg)

                presets
            }
            .padding(.vertical, DesignTokens.Spacing.sm)
        }
        .pulpeRootBottomInset()
    }

    private var header: some View {
        PageHeader(title: AppLocale.string("Objectifs"))
    }

    /// The progressions are read after the list: a total missing one would be too low, and wrong.
    nonisolated static func savedTotal(
        of goals: [SavingsGoal], progressById: [String: SavingsGoalProgress]
    ) -> Decimal? {
        let saved = goals.compactMap { progressById[$0.id]?.confirmed }
        return saved.count == goals.count ? saved.reduce(0, +) : nil
    }

    private var totalLine: some View {
        Group {
            if let total = Self.savedTotal(of: store.goals, progressById: store.progressById) {
                totalText(total)
            } else {
                // Still: a progression that could not be read leaves nothing on its way.
                SavingsGoalsTotalPlaceholder()
            }
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
        .padding(.top, -DesignTokens.Spacing.md)
    }

    /// « 9’400 mis de côté »: what every goal holds, the tab's one highlighted figure.
    private func totalText(_ total: Decimal) -> some View {
        let amount = total.asAmount(for: userSettingsStore.currency)
        return Text(highlighting: AppLocale.attributed("**\(amount)** mis de côté")) { figure in
            figure.font(PulpeTypography.subtitleFigure).foregroundStyle(Color.textPrimary)
        }
        .font(PulpeTypography.bodyLarge)
        .foregroundStyle(Color.textSecondary)
        // Hidden amounts: the band's width would tell the number of digits. Beside a goal, that
        // goal's amount already wears the screen's one highlight.
        .textRenderer(TextHighlightRenderer(fontName: "Poppins-SemiBold", isActive: !amountsHidden && onSelect == nil))
        .sensitiveAmount()
        .accessibilityIdentifier("savingsGoalsTotal")
    }

    /// « Pour commencer »: three starting points; each opens the form with its name.
    private var presets: some View {
        let presets: [(name: String, hint: String)] = [
            (AppLocale.string("Coussin de sécurité"), AppLocale.string("Trois mois de charges, sans échéance")),
            (AppLocale.string("Voyage"), AppLocale.string("Un montant et une date de départ")),
            (AppLocale.string("Gros achat"), AppLocale.string("Voiture, canapé, ordinateur")),
        ]
        return VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SectionHeader(title: AppLocale.string("Pour commencer"))
            VStack(spacing: DesignTokens.Spacing.none) {
                ForEach(Array(presets.enumerated()), id: \.offset) { index, preset in
                    if index > 0 { Divider().overlay(Color.outlineVariant) }
                    Button { createGoal(named: preset.name) } label: {
                        PulpeListRow(title: preset.name, subtitle: preset.hint) { EmptyView() }
                    }
                    .plainPressedButtonStyle()
                    .contentShape(Rectangle())
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .pulpeSurfaceCard()
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
    }

    private func clearPreset() { presetName = nil }

    private func createGoal(named name: String? = nil) {
        presetName = name
        isCreatingGoal = true
    }

    // MARK: - List

    private var goalList: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                header
                totalLine
                activeTiles
                ForEach(SavingsGoalStatus.listOrder.filter { $0 != .active }, id: \.self) { status in
                    let goals = store.goals.filter { $0.status == status }
                    if !goals.isEmpty {
                        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                            SectionHeader(title: status.sectionTitle)
                            goalRows(goals)
                        }
                        .padding(.horizontal, DesignTokens.Spacing.lg)
                    }
                }
            }
            .padding(.vertical, DesignTokens.Spacing.sm)
        }
        .pulpeRootBottomInset()
        .refreshable {
            await store.forceRefresh()
            await store.refreshProgress()
        }
        .accessibilityIdentifier("savingsGoalsListRoot")
    }

    /// The goals in progress, two by two or one under the other at the largest texts, then the
    /// tile that adds one.
    private var activeTiles: some View {
        let goals = store.goals.filter { $0.status == .active }
        let gap = DesignTokens.GoalTile.gap
        return VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            if !goals.isEmpty {
                SectionHeader(title: SavingsGoalStatus.active.sectionTitle)
            }
            let column = GridItem(.flexible(), spacing: gap, alignment: .top)
            LazyVGrid(columns: dynamicTypeSize.isAccessibilitySize ? [column] : [column, column], spacing: gap) {
                ForEach(goals) { goal in
                    tile(goal).accessibilityIdentifier("savingsGoalRow-\(goal.id)")
                }
                NewGoalTile { createGoal() }
                    .accessibilityIdentifier("savingsGoalsAddButton")
            }
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
    }

    @ViewBuilder
    private func tile(_ goal: SavingsGoal) -> some View {
        let isSelected = onSelect != nil && goal.id == selectedGoalId
        let content = SavingsGoalTile(
            goal: goal,
            progress: store.progressById[goal.id],
            currency: userSettingsStore.currency,
            isSelected: isSelected
        )
        if let onSelect {
            content.selectsBesidePane(isSelected: isSelected, lifts: false) { onSelect(goal.id) }
        } else {
            NavigationLink(value: SavingsGoalDestination.detail(goal)) { content }
                .buttonStyle(.plain)
        }
    }

    @ViewBuilder
    private func goalRows(_ goals: [SavingsGoal]) -> some View {
        let rows = VStack(spacing: DesignTokens.Spacing.none) {
            ForEach(goals) { goal in
                if goal.id != goals.first?.id { Divider().overlay(Color.outlineVariant) }
                row(goal).accessibilityIdentifier("savingsGoalRow-\(goal.id)")
            }
        }
        if onSelect != nil {
            // Beside the projection the rows sit bare on the canvas and the one shown
            // lifts, as the budgets list does; a card would swallow the lifted tile.
            rows
        } else {
            rows.padding(.horizontal, DesignTokens.Spacing.lg).pulpeSurfaceCard()
        }
    }

    @ViewBuilder
    private func row(_ goal: SavingsGoal) -> some View {
        let content = SavingsGoalRow(
            goal: goal,
            progress: store.progressById[goal.id],
            currency: userSettingsStore.currency,
            isBesideDetail: onSelect != nil
        )
        if let onSelect {
            content.selectsBesidePane(isSelected: goal.id == selectedGoalId) { onSelect(goal.id) }
        } else {
            NavigationLink(value: SavingsGoalDestination.detail(goal)) { content }
                .buttonStyle(.plain)
        }
    }
}
