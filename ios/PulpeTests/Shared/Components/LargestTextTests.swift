@testable import Pulpe
import SwiftUI
import Testing

/// The largest text iOS offers, on the narrowest iPhone.
@Suite(.serialized)
@MainActor
struct LargestTextTests {
    struct Page: CustomTestStringConvertible, Sendable {
        let testDescription: String
        let view: @MainActor () -> AnyView

        init(_ name: String, @ViewBuilder _ view: @escaping @MainActor () -> some View) {
            testDescription = name
            self.view = { AnyView(view()) }
        }
    }

    static let size = CGSize(width: 375, height: 812)

    @Test("Nothing runs past the sides of the screen", arguments: pages)
    func pageStaysWithinTheScreen(page: Page) async throws {
        let window = try await Self.window(showing: page)
        defer { window.close() }
        // A width lands on a third of a point; nought is a page that nothing measured.
        #expect((1..<Self.size.width + 1).contains(window.widestPage))
    }

    @Test("What does not fit scrolls, so the buttons stay reachable", arguments: [
        "Activer les rappels", "Confirmer l'effet", "Découverte des objectifs", "Accord pour la clé", "Maintenance",
    ])
    func tallSheetScrolls(name: String) async throws {
        let page = try #require(Self.pages.first { $0.testDescription == name })
        let window = try await Self.window(showing: page)
        defer { window.close() }
        #expect(window.scrollViews.contains { $0.contentSize.height > $0.bounds.height })
    }

    @Test("A confirmation keeps its words beside « Annuler », and leaves room for the page")
    func undoToastFitsTheScreen() {
        let toast = UIHostingController(rootView: ToastView(
            toast: .init(message: "Dépense supprimée", detail: "Courses · 12'345.60 CHF", type: .undo, undoAction: {}),
            onDismiss: {}, onUndo: {}
        ).dynamicTypeSize(.accessibility5))
        let height = toast.sizeThatFits(in: CGSize(width: Self.size.width, height: .infinity)).height
        #expect((1..<Self.size.height * 0.75).contains(height))
    }

    static func window(showing page: Page, text: DynamicTypeSize = .accessibility5) async throws -> HostedScreen {
        let goals = MockSavingsGoalService()
        goals.stubbedDeletionImpact = TestDataFactory.createDeletionImpact()
        let accounts = MockAssetService()
        accounts.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: TransferFixtures.book)
        let assets = AssetStore(service: accounts)
        await assets.forceRefresh()
        let flags = try #require(UserDefaults(suiteName: "largest-text"))
        flags.set(true, forKey: "pulpe.feature_flags.net_worth")
        let window = try HostedScreen(
            showing: page.view()
                .environment(AppState())
                .environment(BudgetDetailsRouter())
                .environment(BudgetListStore())
                .environment(SavingsGoalStore(service: goals))
                .environment(UserSettingsStore())
                .environment(UIPreferencesState())
                .environment(CurrentMonthStore())
                .environment(DashboardStore())
                .environment(assets)
                .environment(TagStore())
                .environment(FeatureFlagsStore(defaults: flags))
                .environment(ToastManager())
                .environment(\._accessibilityReduceMotion, true)
                .dynamicTypeSize(text),
            size: size, insets: UIEdgeInsets(top: 50, left: 0, bottom: 34, right: 0)
        )
        try await Task.sleep(for: .milliseconds(400))
        return window
    }

    nonisolated static let pages = [
        goalPages, budgetPages, netWorthPages, accountPages, authPages, onboardingPages,
    ].flatMap(\.self)

    // MARK: - Goals

    private static let goal = SavingsGoal(
        id: "goal", userId: "user", name: "Vacances au Japon", targetAmount: 123_456.78,
        targetDate: "2027-09-24", status: .active,
        createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate, startDate: "2026-09-24"
    )

    private static func planMonth(_ month: Int, planned: Decimal) -> SavingsGoalPlanMonth {
        SavingsGoalPlanMonth(
            month: month, year: 2027, state: month == 1 ? .current : .gap, isLocked: false,
            isContributionEligible: true, hasBudget: true, isProvisionable: true,
            plannedAmount: planned, confirmedAmount: 0, plannedCumulative: 0, confirmedCumulative: 0,
            lines: [SavingsGoalPlanLine(
                budgetLineId: "line-\(month)", amount: planned, checkedAt: nil, isManuallyAdjusted: false
            )]
        )
    }

    private static func simulator(_ planned: [Decimal]) -> some View {
        GoalPlanSimulatorSheet(
            goal: goal,
            progress: TestDataFactory.createGoalProgress(
                confirmed: 12_345.60, targetAmount: goal.targetAmount, targetDate: goal.targetDate,
                months: planned.enumerated().map { planMonth($0.offset + 1, planned: $0.element) }
            ),
            currency: .chf, plannedWithdrawals: [], onApplied: {}, onOpenBudget: { _ in }, onPlanConflict: {}
        )
    }

    nonisolated private static let goalPages: [Page] = [
        Page("Nouvel objectif") { SavingsGoalFormSheet(goal: nil, userCurrency: .chf) },
        Page("Modifier l'objectif") { SavingsGoalFormSheet(goal: goal, userCurrency: .chf) },
        Page("Ajuster mon plan") { simulator([1_250.50, 1_250.50, 1_250.50]) },
        Page("Ajuster mon plan, mois inégaux") { simulator([1_250.50, 12_345.60, 0]) },
        Page("Supprimer l'objectif") { GoalDeletionSheet(goal: goal, currency: .chf) { _ in } },
        Page("Objectif en pause") {
            GoalGenerationStopSheet(
                lines: [
                    .init(budgetLineId: "1", amount: 1_250.50, month: 1, year: 2027),
                    .init(budgetLineId: "2", amount: 12_345.60, month: 9, year: 2027),
                ],
                context: .status(.paused), currency: .chf, goalName: goal.name, savedAmount: 12_345.60
            ) { _ in }
        },
        Page("Découverte des objectifs") { SavingsGoalsIntroCover(currency: .chf) { _ in } },
    ]

    // MARK: - Months, forecasts and models

    private static let line = TestDataFactory.createBudgetLine(
        id: "courses", name: "Courses alimentaires du mois", amount: 12_345.60
    )
    private static let ledger = MonthLedger(
        lines: [
            line,
            TestDataFactory.createBudgetLine(id: "salaire", name: "Salaire", amount: 23_456.70, kind: .income),
        ],
        transactions: [TestDataFactory.createTransaction(budgetLineId: "courses", name: "Migros", amount: 13_579.15)],
        rollover: -1_234.55
    )

    private static func movement(editing: Pulpe.Transaction? = nil) -> some View {
        MovementSheet(context: MovementSheetContext(
            budgetId: "budget", budgetLines: ledger.lines, transactions: ledger.transactions, rollover: 0,
            editing: editing
        ))
    }

    nonisolated private static let model = BudgetTemplate(
        id: "model", name: "Mois type avec le petit crédit", description: nil, userId: nil, isDefault: true,
        createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
    )

    /// September has movements: what is spent beside what was planned.
    private static var spread: MockBudgetLineService {
        let service = MockBudgetLineService()
        service.stubbedSpreadOccurrences = [8, 9, 10].map { month in
            SpreadOccurrence(
                budgetLineId: "\(month)", budgetId: "\(month)", month: month, year: 2026, name: line.name,
                amount: 1_250.50, kind: .expense, checkedAt: nil, originalAmount: nil,
                consumed: month == 9 ? 1_234.50 : 0, transactionCount: month == 9 ? 2 : 0
            )
        }
        return service
    }

    private static let forecasts = [-1_234.55, 640, 1_420, 1_960, 2_310, 12_720].enumerated().map { month, remaining in
        TestDataFactory.createBudgetSparse(id: "\(month)", month: month + 1, year: 2027, remaining: remaining)
    }

    nonisolated private static let budgetPages: [Page] = [
        Page("Mois à combler") {
            ScrollView {
                HomeHeroCard(
                    metrics: .init(
                        totalIncome: 12_345.60, totalExpenses: 24_691.20, totalSavings: 0, available: 12_345.60,
                        endingBalance: -12_345.60, remaining: -12_345.60, rollover: 0
                    ),
                    fallbackPlannedBalance: 640, trajectory: nil, onCover: {}, onTapCalculation: {}
                )
            }
        },
        Page("Nouveau mouvement") { movement() },
        Page("Modifier le mouvement") { movement(editing: ledger.transactions[0]) },
        Page("Nouvelle prévision") {
            AddBudgetLineSheet(budgetId: "budget", anchorMonth: 9, anchorYear: 2026) { _ in }
        },
        Page("Modifier la prévision") { EditBudgetLineSheet(budgetLine: line, userCurrency: .chf) { _ in } },
        Page("Rattraper le dépassement") {
            CatchUpSheet(ledger: ledger, focusLineId: "courses", month: 9, currency: .chf) { _ in }
        },
        Page("Étaler la dépense") {
            SpreadExistingSheet(
                source: SpreadExistingSource(
                    id: "courses", sourceType: .budgetLine, kind: .expense, name: line.name,
                    total: 12_345.60, month: 9, year: 2026
                ),
                currency: .chf
            ) { _ in }
        },
        Page("Dépense étalée") {
            SpreadOccurrencesSheet(
                spreadGroupId: "spread", kind: .expense, referencePeriod: BudgetPeriod(month: 9, year: 2026),
                payDayOfMonth: nil, currency: .chf, service: spread
            )
        },
        Page("Puiser dans l'épargne") {
            SavingsWithdrawalSheet(prefill: SavingsWithdrawalPrefill(
                budgetId: "budget", anchorMonth: 9, anchorYear: 2026, missingAmount: 12_345.60
            )) { _ in }
        },
        Page("Nouveau budget") {
            CreateBudgetView(
                month: 9, year: 2026, templateService: ListPagesLoadingTests.Templates(content: .loaded)
            ) { _ in }
        },
        Page("Planifier plusieurs mois") {
            PlanBudgetsView(viewModel: PlanBudgetsViewModel(
                payDayOfMonth: 25, loadTemplates: { [model] },
                loadLines: { ListPagesLoadingTests.Templates.lines(of: $0) }
            )) { _ in }
        },
        Page("Choisir un mois") {
            MonthYearPickerSheet(
                title: "Premier mois", initial: BudgetPeriod(month: 9, year: 2026), yearRange: 2026...2029
            ) { _ in }
        },
        Page("Bilan du mois") {
            MonthRecapSheet(
                recap: MonthRecap(
                    budgetId: "budget", month: 9, year: 2026, openedMonth: 10, income: 23_456.70,
                    expenses: 24_691.25, savings: 1_088, previousRollover: 365.50, endingBalance: -1_234.55,
                    carriedOver: -869.05, startingAvailable: 22_587.65
                ),
                onShowDetails: {}, onAcknowledge: {}, loadDetails: { _ in throw URLError(.notConnectedToInternet) }
            )
        },
        Page("Suivi du budget") {
            RealizedBalanceSheet(
                metrics: .init(
                    totalIncome: 23_456.70, totalExpenses: 24_691.25, totalSavings: 1_088, available: 23_456.70,
                    endingBalance: -1_234.55, remaining: -1_234.55, rollover: 365.50
                ),
                realizedMetrics: .init(
                    realizedIncome: 23_456.70, realizedExpenses: 12_345.60, realizedBalance: 11_111.10,
                    checkedItemsCount: 12, totalItemsCount: 25, checkedSavingsAmount: 250
                ),
                period: BudgetPeriod(month: 1, year: 2027), onReconcile: {}
            )
            .environment(DashboardStore(initialBudgets: forecasts))
        },
        Page("Activer les rappels") { NotificationPrimeSheet {} },
        Page("Comparer avec mes comptes") {
            ReconcileAccountsSheet(
                month: .init(
                    budgetId: "budget",
                    realizedMetrics: .init(
                        realizedIncome: 23_456.70, realizedExpenses: 12_345.60, realizedBalance: 11_111.10,
                        checkedItemsCount: 12, totalItemsCount: 18, checkedSavingsAmount: 300
                    ),
                    available: 900
                ),
                checking: .init(
                    items: [], transactions: [], budgetLines: [], syncingTransactionIds: [],
                    syncingBudgetLineIds: [], toggle: { _ in false }
                ),
                onAdjustmentCreated: { _ in }
            )
        },
        Page("Aide de la comparaison") {
            NavigationStack { ReconcileGuideView(source: .auto, currency: .chf) { _ in } }
        },
        Page("Nouveau modèle") { CreateTemplateView { _ in } },
        Page("Modifier une ligne du modèle") {
            EditTemplateLineSheet(
                templateLine: TemplateLine(
                    id: "line", templateId: "model", name: line.name, amount: 12_345.60, kind: .saving,
                    recurrence: .fixed, description: "", createdAt: TestDataFactory.fixedDate,
                    updatedAt: TestDataFactory.fixedDate
                ),
                userCurrency: .chf
            ) { _, _ in }
        },
        Page("Confirmer l'effet") {
            ImpactConfirmSheet(
                title: "Pointer aussi les mouvements ?",
                message: "Courses a encore 1 mouvement à pointer : Migros, 84.30 le 3 septembre.",
                note: "Pointer ne change pas ton disponible.", currency: .chf,
                primary: .init(title: "Oui, tout pointer") {},
                secondary: .init(title: "Non, juste la prévision") {}
            )
        },
    ]
}

extension LargestTextTests {
    // MARK: - Net worth

    nonisolated private static let netWorthPages: [Page] = [
        Page("Mon patrimoine") { NavigationStack { NetWorthView() } },
        Page("Nouvel élément") { AssetFormSheet(asset: nil, currency: .chf) },
        Page("Modifier l'élément") {
            AssetFormSheet(asset: TransferFixtures.dupont, currency: .chf, assets: TransferFixtures.book)
        },
        Page("Nouveau transfert") {
            TransferFormSheet(target: .new(fromId: TransferFixtures.courant.id), accounts: TransferFixtures.book)
        },
        Page("Ligne de création") {
            TransferFormSheet(
                target: .edit(TransferFixtures.stored(
                    12_345.60, from: TransferFixtures.courant.id, to: TransferFixtures.dupont.id, isCreation: true
                )),
                accounts: TransferFixtures.book
            )
        },
        Page("Compte par défaut") {
            DefaultAccountSheet(request: .init(asset: TransferFixtures.courant, mode: .set)) {}
        },
        Page("Renommer le type") {
            RenameAssetTypeSheet(type: .init(id: "c1", name: "Comptes", total: 1_000, assets: []))
        },
        Page("Découverte du patrimoine") { NetWorthIntroSheet(source: .auto, isEmpty: false, currency: .chf) { _ in } },
        Page("Comptes séparés") { SeparatedGuideSheet(source: .auto, currency: .chf) {} },
    ]

    // MARK: - Account

    nonisolated private static let accountPages: [Page] = [
        Page("Mon compte") { NavigationStack { AccountView() } },
        Page("Préférences") { NavigationStack { PreferencesView() } },
        Page("Sécurité") { NavigationStack { SecuritySettingsView() } },
        Page("Jour de paie") { PayDayPickerSheet() },
        Page("Prénom") { EditFirstNameSheet(initialFirstName: "Marie-Antoinette") },
        Page("Une idée ? Un souci ?") { SuggestionSheet() },
        Page("Ton avis") { FeedbackSheet(source: .settings) },
        Page("Changer le mot de passe") { ChangePasswordSheet(onSuccess: {}) },
        Page("Confirmer le mot de passe") { ConfirmPasswordSheet(onVerify: { _ in nil }) },
        Page("Vérifier la clé") { VerifyRecoveryKeySheet(onSuccess: {}) },
        Page("Mise à jour disponible") {
            UpdateAvailableSheet(version: "1.15.0", storeURL: AppURLs.webappBudgetTemplates, onClose: {})
        },
        Page("Mise à jour obligatoire") { ForceUpdateView(storeURL: AppURLs.webappBudgetTemplates) },
        Page("Maintenance") { MaintenanceView() },
        Page("Hors ligne") { NetworkUnavailableView(onRetry: {}, onSignOut: {}) },
    ]

    // MARK: - Signing in

    nonisolated private static let authPages: [Page] = [
        Page("Connexion") { LoginView() },
        Page("Mot de passe oublié") { ForgotPasswordSheet(onClose: {}) },
        Page("Clé de récupération") {
            RecoveryKeySheet(recoveryKey: "ABCD-EFGH-IJKL-MNOP-QRST", onAcknowledge: {})
        },
        Page("Accord pour la clé") {
            Color.surface.overlay { RecoveryKeyConsentDialog(isPresented: true, onAccept: {}, onLater: {}) }
        },
        Page("Code PIN") {
            PinEntryView(firstName: "Marie-Antoinette", onSuccess: {}, onForgotPin: {}, onLogout: {})
        },
        Page("Choisir le code PIN") { PinSetupView(onComplete: {}, onLogout: {}) },
        Page("Changer le code PIN") { ChangePinView(onSuccess: {}) },
        Page("Code PIN oublié") { PinRecoveryView(onComplete: {}, onCancel: {}, onSessionExpired: {}) },
    ]

    // MARK: - Onboarding

    private static func state(income: Decimal, housing: Decimal) -> OnboardingState {
        let state = OnboardingState()
        state.firstName = "Marie-Antoinette"
        state.monthlyIncome = income
        state.housingCosts = housing
        state.healthInsurance = 1_350.50
        state.phonePlan = 50
        return state
    }

    nonisolated private static let onboardingPages: [Page] = [
        Page("Bienvenue") { WelcomeStep(state: OnboardingState()) },
        Page("Ton prénom") { FirstNameStep(state: state(income: 0, housing: 0)) },
        Page("Tes revenus") { IncomeStep(state: state(income: 12_345.60, housing: 0)) },
        Page("Tes charges") { ChargesStep(state: state(income: 12_345.60, housing: 11_500)) },
        Page("Ton épargne") { SavingsStep(state: state(income: 12_345.60, housing: 1_500)) },
        Page("Ton budget") { BudgetPreviewStep(state: state(income: 12_345.60, housing: 1_500)) },
        Page("Ton budget, trop de charges") { BudgetPreviewStep(state: state(income: 2_500, housing: 11_900)) },
        Page("Créer ton compte") { RegistrationStep(state: OnboardingState()) },
        Page("Autre dépense") { AddCustomExpenseSheet(kind: .expense, currency: .chf, available: 12_345.60) { _ in } },
        Page("Bienvenue dans l'app") { PostOnboardingHandoffView(onContinue: {}) },
    ]
}
