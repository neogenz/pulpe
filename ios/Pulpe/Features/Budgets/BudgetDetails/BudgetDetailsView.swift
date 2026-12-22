import SwiftUI

struct BudgetDetailsView: View {
    let budgetId: String
    @Environment(AppState.self) var appState
    // Internal so the same-type routing extension can read these dependencies.
    @Environment(BudgetDetailsRouter.self) private var tabRouter
    @State var router = BudgetDetailsRouter()
    @State private var isOnScreen = false
    @Environment(\.budgetMonthsInSidebar) private var isBesideList
    @Environment(UserSettingsStore.self) var userSettingsStore
    @Environment(BudgetListStore.self) private var budgetListStore
    @Environment(DashboardStore.self) private var dashboardStore
    @Environment(CurrentMonthStore.self) private var currentMonthStore
    @Environment(SavingsGoalStore.self) private var savingsGoalStore
    @Environment(TagStore.self) var tagStore
    @Environment(AssetStore.self) private var assetStore
    @Environment(FeatureFlagsStore.self) private var featureFlags
    // Internal so the routing extension can read it when it dispatches a toggle.
    @Environment(\.amountsHidden) var amountsHidden
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State var coordinator: BudgetDetailsCoordinator
    // Internal so the savings-withdrawal extension can read its screen state.
    @State var projector: BudgetDetailsProjector
    init(
        budgetId: String,
        budgetService: any BudgetServicing = BudgetService.shared,
        budgetLineService: any BudgetLineServicing = BudgetLineService.shared
    ) {
        self.budgetId = budgetId
        let initialCoordinator = BudgetDetailsCoordinator(
            budgetId: budgetId,
            budgetService: budgetService,
            budgetLineService: budgetLineService
        )
        self._coordinator = State(initialValue: initialCoordinator)
        self._projector = State(
            initialValue: BudgetDetailsProjector(
                dataStore: initialCoordinator.dataStore,
                filtersStore: initialCoordinator.filtersStore,
                syncStore: initialCoordinator.syncStore
            )
        )
    }

    /// Savings goal names keyed by goal id (PUL-12). Read from the app-level
    /// `SavingsGoalStore` directly, keeping the projection layer independent of the
    /// goals cache. Re-evaluates via Observation when goals load, surfacing the
    /// "Objectif" chip on the saving rows once resolved.
    var savingsGoalNamesById: [String: String] {
        var names: [String: String] = [:]
        for goal in savingsGoalStore.goals {
            names[goal.id] = goal.name
        }
        return names
    }

    /// Every account of Mon patrimoine by id, so a prévision names the one it is linked to.
    var assetsById: [String: Asset] {
        guard featureFlags.isNetWorthEnabled else { return [:] }
        return Dictionary(uniqueKeysWithValues: (assetStore.netWorth?.assets ?? []).map { ($0.id, $0) })
    }

    private var checkedFilterBinding: Binding<CheckedFilterOption> {
        let coord = coordinator
        return Binding(
            get: { coord.filtersStore.checkedFilter },
            set: { newValue in Task { await coord.dispatch(.setCheckedFilter(newValue)) } }
        )
    }

    private var typeFilterBinding: Binding<BudgetLineKindFilter> {
        let coord = coordinator
        return Binding(
            get: { coord.filtersStore.typeFilter },
            set: { newValue in Task { await coord.dispatch(.setTypeFilter(newValue)) } }
        )
    }

    var body: some View {
        @Bindable var router = router
        @Bindable var syncStore = coordinator.syncStore
        let screenState = projector.screenState

        return Group {
            switch screenState.content {
            case .loaded:
                content
                    .transition(.opacity)
            case .failed: // the projector sets terminalError in the same pass; the fallback never renders
                ErrorView(error: projector.terminalError ?? APIError.invalidResponse) {
                    await coordinator.dispatch(.loadDetails(force: false))
                }
                .transition(.opacity)
            case .loading:
                BudgetDetailsSkeletonView()
                    .transition(.opacity)
            }
        }
        .trackScreen("BudgetDetails")
        .animation(DesignTokens.Animation.smoothEaseOut, value: screenState.content)
        // Kept for the back button of pushed pages; the bar shows the month and its period.
        .barTitle(
            verbatim: pageTitle,
            caption: periodRange,
            backTitle: screenState.monthYear.isEmpty ? "Budget" : screenState.monthYear
        )
        .task(id: screenState.budgetId) {
            coordinator.bind(
                budgetListStore: budgetListStore,
                dashboardStore: dashboardStore,
                currentMonthStore: currentMonthStore,
                savingsGoalStore: savingsGoalStore,
                assetStore: assetStore
            )
            // The budget first: until its load is dispatched the screen has neither a
            // skeleton nor content, and the two lookups below cost a round trip each.
            if !screenState.hasAllBudgets {
                await coordinator.dispatch(.loadDetails(force: false))
            } else {
                await coordinator.dispatch(.reloadCurrentBudget)
            }
            // Resolve "Objectif" names for saving rows / the line detail chip.
            await savingsGoalStore.loadIfNeeded()
            await tagStore.loadIfNeeded()
            // Names the account each linked prévision moves money to or from, like the web's budget page.
            if featureFlags.isNetWorthEnabled { await assetStore.loadIfNeeded() }
        }
        // A movement filed on a separated account leaves the budget before the next reload.
        .onChange(of: assetStore.netWorth, initial: true) { _, netWorth in
            coordinator.dataStore.registerSeparatedAccounts(netWorth?.assets ?? [])
        }
        .task(id: screenState.referencedTagIds) { await tagStore.loadIfNeeded(for: screenState.referencedTagIds) }
        .sheet(item: $router.sheet) { destination in
            BudgetDetailSheetContent(destination: destination)
                .environment(coordinator)
        }
        .navigationDestination(for: BudgetLinePushRoute.self) { route in
            pushDestination(for: route)
        }
        .modifier(CheckAllConfirmation(
            coordinator: coordinator,
            transactionsByLineId: screenState.transactionsByLineId,
            currency: userSettingsStore.currency,
            amountsHidden: amountsHidden,
            toastContext: toastContext
        ))
        .modifier(PlannedWithdrawalUndoAlert(
            syncStore: syncStore, currency: userSettingsStore.currency, amountsHidden: amountsHidden
        ) { tx in
            Task { await coordinator.dispatch(.softDeleteTransaction(tx, toastContext)) }
        })
        .modifier(DeleteMonthMenu(
            coordinator: coordinator,
            screenState: screenState,
            toastContext: toastContext,
            monthSelection: monthSelection,
            typeFilter: typeFilterBinding
        ))
        .modifier(BudgetSidebarSelectionSync(budgetId: budgetId, coordinator: coordinator))
        .environment(router)
        .onAppear {
            router.bind(to: appState)
            tabRouter.keepSheet(on: monthContext, isBesideList: isBesideList)
            router.takeSheet(from: tabRouter, for: coordinator.dataStore.budgetId)
            isOnScreen = true
        }
        .onDisappear { isOnScreen = false }
        .onChange(of: coordinator.dataStore.budget != nil) {
            tabRouter.keepSheet(on: monthContext, isBesideList: isBesideList)
        }
        // A covered page reloads anyway when it comes back.
        .onChange(of: budgetListStore.invalidationGeneration) { _, generation in
            guard isOnScreen else { return }
            Task { await coordinator.reloadAfterInvalidation(generation) }
        }
    }

    /// The report as a row of Revenus, under « À pointer » as under « Tout »: the top no longer
    /// states it, so this row is the way to the month before. It is never a thing to point.
    private var sectionRollover: SectionRollover? {
        let screenState = projector.screenState
        guard screenState.checkedFilter != .over,
              let rollover = screenState.rollover, rollover.amount.rounded(2) != 0,
              let month = screenState.hero.month, let year = screenState.hero.year else { return nil }
        return SectionRollover(
            sourceMonth: ReportWording.sourceMonth(before: month, year: year, among: budgetListStore.budgets),
            amount: rollover.amount,
            onTap: rollover.previousBudgetId.map { id in { router.pushMonth(id) } },
            subtitle: upcomingReportSubtitle
        )
    }

    private var content: some View {
        let screenState = projector.screenState
        let rollover = sectionRollover
        let upcomingReportMonth = upcomingReportMonth

        return ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                BudgetDetailHero(
                    metrics: screenState.hero.metrics,
                    overrun: screenState.hero.overrun,
                    note: heroNote,
                    isUpcoming: upcomingReportMonth != nil,
                    onTapCalculation: { router.present(.realizedBalance) },
                    onCover: coverWithSavings
                )
                .padding(.horizontal, DesignTokens.Spacing.lg)
                .padding(.top, DesignTokens.HeroAmount.pageTopInset)

                if upcomingReportMonth == nil {
                    BudgetTypeFilter(checked: checkedFilterBinding, counts: screenState.checkedCounts)
                        .padding(.top, DesignTokens.Spacing.xxl)
                }

                if screenState.checkedFilter == .over, screenState.canCatchUp {
                    Button("Rattraper le dépassement") { router.present(.catchUp(focusLineId: nil)) }
                        .secondaryButtonStyle(size: .small)
                        .padding(.horizontal, DesignTokens.Spacing.lg)
                        .padding(.top, DesignTokens.Spacing.md)
                        .accessibilityIdentifier("budgetCatchUpButton")
                }

                if screenState.canShowEmptyChecked {
                    ContentUnavailableView {
                        Label("Tout est pointé", systemImage: "checkmark.circle.fill")
                    } description: {
                        Text("Bien joué ! Passe sur « Tout » pour revoir tes prévisions.")
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, DesignTokens.Spacing.xxl)
                }

                if screenState.canShowEmptyOver {
                    ContentUnavailableView {
                        Label("Plus rien ne dépasse ce mois-ci.", systemImage: "checkmark.circle")
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, DesignTokens.Spacing.xxl)
                }

                ForEach(screenState.sections) { section in
                    BudgetMixedSection(
                        kind: section.kind,
                        items: section.items,
                        free: section.free,
                        total: section.total + (section.kind == .income ? rollover?.amount ?? 0 : 0),
                        rollover: section.kind == .income ? rollover : nil,
                        // The page « + » notes a movement; these footers add a prévision.
                        onAdd: { router.present(.addBudgetLine(section.kind)) },
                        showsChevrons: upcomingReportMonth != nil,
                        currency: userSettingsStore.currency,
                        goalNamesById: savingsGoalNamesById,
                        tagNamesById: tagStore.namesById,
                        assetsById: assetsById,
                        savingsWithdrawalOriginMonthName: savingsWithdrawalOriginMonthName,
                        checkingTipLineId: screenState.checkingTipLineId,
                        onPrepareTogglePointed: coordinator.prepareToggleBudgetLine,
                        onTap: { line in
                            openLine(line.id)
                        },
                        onTogglePointed: { line in handlePointGesture(on: line) },
                        onTapMovement: { router.present(.movement(lineId: nil, transactionId: $0.id)) },
                        onToggleMovement: toggleTransaction
                    )
                }

                // No section left to carry a footer (empty month, every kind filtered out).
                if screenState.sections.isEmpty, !screenState.canShowEmptyChecked, !screenState.canShowEmptyOver {
                    SectionAddRow(title: AppLocale.string("Ajouter une prévision")) {
                        router.present(.addBudgetLine(.expense))
                    }
                    .padding(.horizontal, DesignTokens.Spacing.lg)
                    .pulpeSurfaceCard()
                    .padding(.horizontal, DesignTokens.Spacing.lg)
                    .padding(.top, DesignTokens.Spacing.xl)
                }

                movementLists

                if upcomingReportMonth != nil {
                    Text("Tu peux déjà pointer une prévision payée d'avance.")
                        .font(PulpeTypography.captionRegular)
                        .foregroundStyle(Color.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, DesignTokens.Spacing.xxxl)
                        .padding(.top, DesignTokens.Spacing.tightGap)
                }

                Color.clear.frame(height: DesignTokens.Spacing.lg)
            }
        }
        .scrollContentBackground(.hidden)
        .refreshable {
            await coordinator.dispatch(.loadDetails(force: true))
        }
        .animation(
            reduceMotion ? nil : DesignTokens.Animation.smoothEaseOut,
            value: screenState.checkedTickHash
        )
        .animation(reduceMotion ? nil : DesignTokens.Animation.smoothEaseOut, value: screenState.checkedFilter)
        .onChange(of: upcomingReportMonth != nil, initial: true) { _, hidden in
            Task { await coordinator.dispatch(.setFilterRailHidden(hidden)) }
        }
        .pulpeRootBottomInset()
        .background { Color.appBackground.ignoresSafeArea() }
        // The month's own « + »: the tab's one writes into the current month and hides here.
        // The page's bottom safe area already ends at the tab bar (or the home indicator
        // beside a side rail), so only the gap is added.
        .overlay(alignment: .bottomTrailing) {
            FloatingAddButton { router.present(.movement(lineId: nil, transactionId: nil)) }
                .padding(.trailing, DesignTokens.Control.fabTrailingInset)
                .padding(.bottom, DesignTokens.Control.fabTabBarGap)
        }
    }
}
