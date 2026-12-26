import SwiftUI

enum UITestLaunchScenario: String {
    case budgetLineWithMovement = "UITEST_BUDGET_LINE_WITH_MOVEMENT"
    case budgetLineWithoutMovement = "UITEST_BUDGET_LINE_WITHOUT_MOVEMENT"
    case budgetPreviousMonth = "UITEST_BUDGET_PREVIOUS_MONTH"
    case budgetCurrentMonth = "UITEST_BUDGET_CURRENT_MONTH"
    case budgetGoalSpreadMetadata = "UITEST_BUDGET_GOAL_SPREAD_METADATA"
    case budgetLinkedForecastDelete = "UITEST_BUDGET_LINKED_FORECAST_DELETE"
    case savingsGoalForm = "UITEST_SAVINGS_GOAL_FORM"
    case savingsGoalFormInvalidInterval = "UITEST_SAVINGS_GOAL_FORM_INVALID_INTERVAL"
    case savingsGoalDetailNameOnly = "UITEST_SAVINGS_GOAL_DETAIL_NAME_ONLY"
    case savingsGoalDetailTargetOnly = "UITEST_SAVINGS_GOAL_DETAIL_TARGET_ONLY"
    case savingsGoalDetailDeadlineOnly = "UITEST_SAVINGS_GOAL_DETAIL_DEADLINE_ONLY"
    case savingsGoalDetailFull = "UITEST_SAVINGS_GOAL_DETAIL_FULL"
    case savingsGoalDeadlineReconciliation = "UITEST_SAVINGS_GOAL_DEADLINE_RECONCILIATION"
    case savingsGoalTemplateLines = "UITEST_SAVINGS_GOAL_TEMPLATE_LINES"
    case contextualCreationHome = "UITEST_CONTEXTUAL_CREATION_HOME"
    case contextualCreationBudget = "UITEST_CONTEXTUAL_CREATION_BUDGET"
    case languageSettings = "UITEST_LANGUAGE_SETTINGS"
    case loginScreen = "UITEST_LOGIN_SCREEN"
    case signupPin = "UITEST_SIGNUP_PIN"
    case planBudgetsPending = "UITEST_PLAN_BUDGETS_PENDING"
    case netWorthAccounts = "UITEST_NET_WORTH_ACCOUNTS"

    static var current: Self? {
        let processInfo = ProcessInfo.processInfo

        if let scenario = processInfo.environment["UITEST_SCENARIO"].flatMap(Self.init(rawValue:)) {
            return scenario
        }

        // Argv may carry the key as-is (UI test runner) or dash-prefixed (simctl
        // launch passes `-FOO` directly, which keeps the dash in argv). Try both.
        return processInfo.arguments.lazy.compactMap { argument in
            Self(rawValue: argument.hasPrefix("-") ? String(argument.dropFirst()) : argument)
        }.first
    }
}

@MainActor
private final class BudgetGoalSpreadUITestService: BudgetServicing, BudgetLineServicing, TagServicing {
    private let months: [BudgetDetails]
    private let budgets: [BudgetSparse]
    private let spreadGroupId: String
    private let occurrences: [SpreadOccurrence]

    init(months: [BudgetDetails], budgets: [BudgetSparse], spreadGroupId: String, occurrences: [SpreadOccurrence]) {
        self.months = months
        self.budgets = budgets
        self.spreadGroupId = spreadGroupId
        self.occurrences = occurrences
    }

    func getBudgetWithDetails(id: String) async throws -> BudgetDetails {
        guard let month = months.first(where: { $0.budget.id == id }) else {
            throw URLError(.badServerResponse)
        }
        return month
    }

    func getBudgetsSparse(fields _: String, year _: Int?) async throws -> [BudgetSparse] {
        budgets
    }

    func getDeletionImpact(id _: String) async throws -> BudgetDeletionImpact { throw URLError(.unsupportedURL) }
    func deleteBudget(id _: String, confirmLinks _: Bool) async throws { throw URLError(.unsupportedURL) }

    func getSpreadOccurrences(spreadGroupId: String) async throws -> [SpreadOccurrence] {
        guard spreadGroupId == self.spreadGroupId else { throw URLError(.badServerResponse) }
        return occurrences
    }

    func getAll() async throws -> [Tag] { [] }
    func create(_: TagCreate) async throws -> Tag { throw URLError(.unsupportedURL) }
    func deleteBudgetLine(id _: String) async throws { throw URLError(.unsupportedURL) }
    /// Pointing a line is the one mutation the detail ledger exercises from a UI test.
    func toggleCheck(id: String) async throws -> BudgetLine {
        guard let line = months.flatMap(\.budgetLines).first(where: { $0.id == id }) else {
            throw URLError(.unsupportedURL)
        }
        return line.toggled()
    }
    func postpone(id _: String) async throws -> BudgetLine { throw URLError(.unsupportedURL) }
    func createSpread(_: BudgetLineSpreadCreate) async throws -> BudgetLineSpreadResponse {
        throw URLError(.unsupportedURL)
    }

    func createSavingsWithdrawal(_: SavingsWithdrawalCreate) async throws -> SavingsWithdrawalResponse {
        throw URLError(.unsupportedURL)
    }

    func deleteSavingsWithdrawal(groupId _: String, scope _: SavingsWithdrawalDeleteScope) async throws {
        throw URLError(.unsupportedURL)
    }

    func spreadExistingBudgetLine(
        id _: String,
        periods _: [BudgetPeriod]
    ) async throws -> BudgetLineSpreadResponse {
        throw URLError(.unsupportedURL)
    }
}

struct BudgetGoalSpreadUITestHarness: View {
    private static let budgetId = "goal-spread-budget"
    private static let lineId = "goal-spread-line"
    private static let goalId = "ui-test-goal"
    // The UUID is the source of truth and the string derives from it. Going the
    // other way needs the failable `UUID(uuidString:)`, whose `nil` on a
    // mistyped literal silently strips the line's spread group — and it lets the
    // literal's casing drift from the uppercase `uuidString` the route carries,
    // which the service compares against.
    private static let spreadGroupId = UUID()
    private static var spreadGroupIdString: String { spreadGroupId.uuidString }

    private let routeService: BudgetGoalSpreadUITestService
    private let savingsGoalService: SavingsGoalIntervalUITestService
    @State private var appState: AppState
    @State private var uiPreferences = UIPreferencesState()
    @State private var savingsGoalStore: SavingsGoalStore
    @State private var userSettingsStore = UserSettingsStore()
    @State private var currentMonthStore = CurrentMonthStore()
    @State private var budgetListStore: BudgetListStore
    @State private var dashboardStore = DashboardStore()
    @State private var tagStore: TagStore

    init(scenario: UITestLaunchScenario = .budgetGoalSpreadMetadata) {
        let appState = AppState()
        // This harness shows the budgets branch alone; `pushOnActiveStack` routes by
        // `selectedTab`, so the default `.currentMonth` would push onto a stack
        // nobody is looking at and every tap-to-detail would silently do nothing.
        appState.selectedTab = .budgets
        let savingsGoalService = SavingsGoalIntervalUITestService(scenario: .budgetGoalSpreadMetadata)
        let now = Date(timeIntervalSince1970: 1_700_000_000)
        let months: [BudgetDetails]
        var occurrences: [SpreadOccurrence] = []
        switch scenario {
        case .budgetLinkedForecastDelete:
            AppLocale.persist(.fr)
            let seed = Self.linkedForecastDeleteSeed(now: now)
            months = [BudgetDetails(budget: seed.budget, transactions: [], budgetLines: [seed.line])]
        case .budgetLineWithMovement:
            months = [Self.month(8, transactions: [Self.movement(now: now)], now: now)]
        case .budgetLineWithoutMovement:
            months = [Self.month(8, now: now)]
        case .budgetPreviousMonth:
            months = [Self.month(7, now: now), Self.month(8, reportFrom: 7, now: now)]
        case .budgetCurrentMonth:
            let period = BudgetPeriodCalculator.periodForDate(Date(), payDayOfMonth: nil)
            months = [Self.month(period.month, year: period.year, now: now)]
        default:
            let seed = Self.goalSpreadSeed(now: now)
            months = [BudgetDetails(budget: seed.budget, transactions: [], budgetLines: [seed.line])]
            occurrences = [
                Self.occurrence(
                    budgetLineId: "goal-spread-july", budgetId: "goal-spread-july-budget", month: 7, amount: 137
                ),
                Self.occurrence(budgetLineId: Self.lineId, budgetId: Self.budgetId, month: 8, amount: 413),
            ]
        }
        let budgets = months.map { BudgetSparse(from: $0.budget) }
        let routeService = BudgetGoalSpreadUITestService(
            months: months,
            budgets: budgets,
            spreadGroupId: Self.spreadGroupIdString,
            occurrences: occurrences
        )
        ProductTips.tourDismissed = true

        self.routeService = routeService
        self.savingsGoalService = savingsGoalService
        _appState = State(initialValue: appState)
        _userSettingsStore = State(initialValue: UserSettingsStore())
        _budgetListStore = State(
            initialValue: BudgetListStore(budgetService: routeService, initialBudgets: budgets)
        )
        _savingsGoalStore = State(initialValue: SavingsGoalStore(service: savingsGoalService))
        _tagStore = State(initialValue: TagStore(service: routeService))
    }

    private static func occurrence(
        budgetLineId: String, budgetId: String, month: Int, amount: Decimal
    ) -> SpreadOccurrence {
        SpreadOccurrence(
            budgetLineId: budgetLineId, budgetId: budgetId, month: month, year: 2026,
            name: "Voyage au Japon", amount: amount, kind: .saving, checkedAt: nil,
            originalAmount: nil, consumed: 0, transactionCount: 0
        )
    }

    /// One month of 2026 with one dépense; `reportFrom` is the month its report comes from.
    private static func month(
        _ month: Int, year: Int = 2026, transactions: [Transaction] = [], reportFrom previous: Int? = nil, now: Date
    ) -> BudgetDetails {
        let budgetId = "month-\(month)"
        let line = BudgetLine(
            id: "line-\(month)", budgetId: budgetId, templateLineId: nil, savingsGoalId: nil,
            name: "Courses du mois \(month)", amount: 250, kind: .expense, recurrence: .fixed,
            isManuallyAdjusted: false, checkedAt: nil, createdAt: now, updatedAt: now
        )
        let budget = Budget(
            id: budgetId, month: month, year: year, description: "", userId: "ui-test",
            templateId: "ui-test-template", endingBalance: nil, rollover: previous.map { _ in 120 },
            remaining: -250, previousBudgetId: previous.map { "month-\($0)" }, createdAt: now, updatedAt: now
        )
        return BudgetDetails(budget: budget, transactions: transactions, budgetLines: [line])
    }

    private static func movement(now: Date) -> Transaction {
        Transaction(
            id: "tx-8", budgetId: "month-8", budgetLineId: "line-8", name: "Marché", amount: 42,
            kind: .expense, transactionDate: now, category: nil, checkedAt: nil, createdAt: now, updatedAt: now
        )
    }

    private static func goalSpreadSeed(now: Date) -> (budget: Budget, line: BudgetLine) {
        var line = BudgetLine(
            id: Self.lineId,
            budgetId: Self.budgetId,
            templateLineId: nil,
            savingsGoalId: Self.goalId,
            name: "Voyage au Japon",
            amount: 413,
            kind: .saving,
            recurrence: .oneOff,
            isManuallyAdjusted: false,
            checkedAt: nil,
            createdAt: now,
            updatedAt: now
        )
        line.spreadGroupId = Self.spreadGroupId
        let budget = Budget(
            id: Self.budgetId,
            month: 8,
            year: 2026,
            description: "Août 2026",
            userId: "ui-test",
            templateId: "ui-test-template",
            endingBalance: nil,
            rollover: nil,
            remaining: 413,
            previousBudgetId: nil,
            createdAt: now,
            updatedAt: now
        )
        return (budget, line)
    }

    private static func linkedForecastDeleteSeed(now: Date) -> (budget: Budget, line: BudgetLine) {
        let budgetId = "linked-delete-budget"
        var line = BudgetLine(
            id: "linked-delete-line",
            budgetId: budgetId,
            templateLineId: nil,
            savingsGoalId: nil,
            name: "Remboursement épargne",
            amount: 477,
            kind: .saving,
            recurrence: .oneOff,
            isManuallyAdjusted: false,
            checkedAt: nil,
            createdAt: now,
            updatedAt: now
        )
        line.savingsWithdrawalGroupId = UUID(uuidString: "00000000-0000-0000-0000-000000000336")
        let budget = Budget(
            id: budgetId,
            month: 9,
            year: 2026,
            description: "Septembre 2026",
            userId: "ui-test",
            templateId: "ui-test-template",
            endingBalance: nil,
            rollover: nil,
            remaining: 477,
            previousBudgetId: nil,
            createdAt: now,
            updatedAt: now
        )
        return (budget, line)
    }

    var body: some View {
        BudgetsTab(
            budgetService: routeService,
            budgetLineService: routeService,
            savingsGoalService: savingsGoalService
        )
        .environment(\.dynamicTypeSize, .uiTest)
        .preferredColorScheme(preferredColorScheme)
        .environment(appState)
        .environment(uiPreferences)
        .environment(userSettingsStore)
        .environment(currentMonthStore)
        .environment(budgetListStore)
        .environment(dashboardStore)
        .environment(savingsGoalStore)
        .injectingNetWorthStores()
        .environment(tagStore)
        .environment(appState.toastManager)
        .environment(\.locale, AppLocale.uiLocale(for: userSettingsStore.locale))
        .task {
            await savingsGoalStore.forceRefresh()
        }
    }

    private var preferredColorScheme: ColorScheme {
        ProcessInfo.processInfo.environment["UITEST_COLOR_SCHEME"] == "dark"
            ? .dark
            : .light
    }
}

extension DynamicTypeSize {
    /// The text size a UI test asks for with `UITEST_DYNAMIC_TYPE`.
    static var uiTest: DynamicTypeSize {
        switch ProcessInfo.processInfo.environment["UITEST_DYNAMIC_TYPE"] {
        case "accessibility3": .accessibility3
        default: .large
        }
    }
}

extension View {
    func uiTestTwoPanes() -> some View { modifier(UITestTwoPanes()) }
}

/// Lays a harness out as the open iPhone Duo does, on any simulator: its width class and its
/// width, shrunk to fit the window, at the height the test gives. Sending the app to the
/// background folds it, then unfolds it: a sheet covers every control a test could tap. Off
/// unless the test asks for it.
private struct UITestTwoPanes: ViewModifier {
    /// The open Duo held sideways, unless the test says otherwise.
    private let openWidth = ProcessInfo.processInfo.environment["UITEST_TWO_PANES_WIDTH"].flatMap(Double.init) ?? 950
    private let openHeight = ProcessInfo.processInfo.environment["UITEST_TWO_PANES"].flatMap(Double.init)
    @Environment(\.scenePhase) private var scenePhase
    @State private var isOpen = true

    @ViewBuilder
    func body(content: Content) -> some View {
        if let openHeight {
            GeometryReader { window in
                let scale = isOpen ? window.size.width / openWidth : 1
                content
                    .environment(\.horizontalSizeClass, isOpen ? .regular : .compact)
                    // The home indicator's room, which the shrunk screen loses.
                    .safeAreaPadding(.bottom, isOpen ? 21 : 0)
                    .frame(width: window.size.width / scale, height: isOpen ? openHeight : window.size.height)
                    .overlay(alignment: .bottom) {
                        Color.clear.frame(height: 1).accessibilityElement().accessibilityIdentifier("twoPanesBottom")
                    }
                    .scaleEffect(scale, anchor: .topLeading)
                    // Shrunk, the bar would sit under the Dynamic Island, which takes its taps.
                    .offset(y: isOpen ? window.safeAreaInsets.top : 0)
            }
            .onChange(of: scenePhase) { _, phase in
                guard phase == .background else { return }
                // As after thirty seconds on the page: the rebuilt one has to load its month.
                BudgetDetailCache.shared.invalidateAll()
                isOpen.toggle()
            }
        } else {
            content
        }
    }
}
