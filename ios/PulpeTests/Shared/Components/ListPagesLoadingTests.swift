@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// Budgets, Objectifs and Modèles while they load, once loaded and with nothing in them.
@Suite(.serialized)
@MainActor
struct ListPagesLoadingTests {
    enum Page: CaseIterable { case budgets, goals, models }
    enum Content { case loading, loaded, empty, cancelled }

    enum Screen: CaseIterable {
        case iPhone, foldedDuo, openDuo

        var size: CGSize {
            switch self {
            case .iPhone: CGSize(width: 393, height: 852)
            case .foldedDuo: CGSize(width: 350, height: 669)
            case .openDuo: CGSize(width: 951, height: 669)
            }
        }

        var insets: UIEdgeInsets {
            switch self {
            case .iPhone: UIEdgeInsets(top: 59, left: 0, bottom: 34, right: 0)
            case .foldedDuo: UIEdgeInsets(top: 24, left: 0, bottom: 21, right: 0)
            case .openDuo: UIEdgeInsets(top: 0, left: 0, bottom: 21, right: 84)
            }
        }
    }

    @Test(arguments: Page.allCases, Screen.allCases)
    func nothingMoves_whenTheListLands(page: Page, screen: Screen) async throws {
        let loading = try await Self.anchors(of: page, .loading, on: screen)
        let loaded = try await Self.anchors(of: page, .loaded, on: screen)
        #expect(loading.title == loaded.title)
        #expect(abs(loading.firstBlock - loaded.firstBlock) <= 1, "\(loading) then \(loaded)")
    }

    @Test(arguments: [Page.goals, .models], Screen.allCases)
    func anEmptyPage_keepsTheTitleWhereAListPutsIt(page: Page, screen: Screen) async throws {
        let empty = try await Self.anchors(of: page, .empty, on: screen)
        let loaded = try await Self.anchors(of: page, .loaded, on: screen)
        #expect(empty.title == loaded.title)
    }

    /// Nothing to pick yet: the page that is coming, or bare paper, never « Choisis un mois ».
    @Test(arguments: Page.allCases)
    func besideTheList_theComingPageThenBarePaper(page: Page) async throws {
        for content in [Content.loading, .empty] {
            let tab = Group {
                switch page {
                case .budgets: BudgetsTab()
                case .goals: SavingsGoalsTab()
                case .models: TemplatesTab(templateService: Templates(content: content))
                }
            }
            let shot = try await Self.shot(of: tab, content, on: .openDuo)
            let isDrawn = stride(from: 130, to: 600, by: 2).contains { y in
                stride(from: 360, to: 940, by: 4).contains { !shot.isPaper(x: $0, y: y) }
            }
            #expect(isDrawn == (content == .loading), "\(content)")
        }
    }

    /// Folding the Duo cancels the read of the list left behind.
    @Test func aCancelledRead_isNotAnError() async {
        let models = TemplateListViewModel(templateService: Templates(content: .cancelled))
        await models.loadTemplates()
        #expect(models.error == nil)
        #expect(models.isAwaitingFirstLoad)
    }

    // MARK: - Reading the screen

    /// The title's last row of ink, the first block's top.
    private struct Anchors { let title: Int; let firstBlock: Int }

    private static func anchors(of page: Page, _ content: Content, on screen: Screen) async throws -> Anchors {
        let models = TemplateListViewModel(templateService: Templates(content: content))
        if content != .loading { await models.loadTemplates() }
        let isOpen = screen == .openDuo
        let list = Group {
            switch page {
            case .budgets: BudgetListView(selectsInPlace: isOpen, selectedBudgetId: isOpen ? "current" : nil)
            case .goals: SavingsGoalsListView(selectedGoalId: isOpen ? "goal" : nil, onSelect: isOpen ? { _ in } : nil)
            case .models: TemplateListView(selectedTemplateId: isOpen ? .constant("model") : nil, viewModel: models)
            }
        }
        let shot = if isOpen {
            try await shot(of: ListBesideDetail(path: .constant(NavigationPath())) { list } detail: {
                Color.clear.tabAccountItems(isShown: content != .empty)
            }, content, on: screen)
        } else {
            try await shot(
                of: NavigationStack { list.pulpeRootBottomInset().pulpeStatusBarBlur() }, content, on: screen
            )
        }

        let title = try #require(shot.firstInk(columns: 26..<130)).upperBound
        // Past a block's rounded corner, and taller than a line of text.
        let firstBlock = try #require(shot.firstBlock(below: title + 1, x: 44, rows: 40))
        return Anchors(title: title, firstBlock: firstBlock)
    }

    private static func shot(of view: some View, _ content: Content, on screen: Screen) async throws -> ScreenPixels {
        let months = MockBudgetService()
        months.stubbedSparse = content == .empty ? [] : Self.months
        let goals = MockSavingsGoalService()
        goals.stubbedGoals = content == .empty ? [] : [Self.goal]
        goals.stubbedProgress = Self.progress
        let budgetStore = BudgetListStore(budgetService: months)
        let goalStore = SavingsGoalStore(service: goals)
        if content == .loading {
            months.gateSparse()
            goals.prepareRefreshRace()
        } else {
            await budgetStore.forceRefresh()
            await goalStore.forceRefresh()
        }
        defer { months.releaseSparse() }

        let defaults = try #require(UserDefaults(suiteName: "ListPagesLoadingTests"))
        defaults.set(true, forKey: SavingsGoalsIntroGate.storageKey)
        let hosted = view
            .environment(AppState())
            .environment(budgetStore)
            .environment(goalStore)
            .environment(UserSettingsStore())
            .environment(UIPreferencesState())
            .environment(CurrentMonthStore())
            .defaultAppStorage(defaults)
            // Without its shimmer a placeholder is as dark as it gets, its card's shadow too.
            .environment(\._accessibilityReduceMotion, true)
        let window = try HostedScreen(
            showing: hosted, size: screen.size, insets: screen.insets,
            sizeClass: screen == .openDuo ? .regular : .compact
        )
        defer { window.close() }
        // Past the fade of the list landing.
        try await Task.sleep(for: .milliseconds(700))
        return try window.pixels()
    }

    private static let months: [BudgetSparse] = {
        let now = Calendar.current.dateComponents([.month, .year], from: Date())
        return [(id: "current", year: now.year ?? 0), (id: "last-year", year: (now.year ?? 0) - 1)].map {
            TestDataFactory.createBudgetSparse(
                id: $0.id, month: now.month, year: $0.year, totalExpenses: 900, totalIncome: 1_000, remaining: 100
            )
        }
    }()

    private static let goal = SavingsGoal(
        id: "goal", userId: "user", name: "Vacances", targetAmount: 1_200, targetDate: nil, status: .active,
        createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
    )

    /// Read, the page writes « 300 mis de côté » where its placeholder stood.
    private static let progress = SavingsGoalProgress(
        goalId: "goal", status: .active, targetAmount: 1_200, targetDate: nil, plannedCumulative: 0, confirmed: 300,
        initialAmount: 0, achievementPercent: 25, monthsElapsed: 0, monthsRemaining: 0, isOverdue: false, pace: 0,
        confirmedPace: 0, required: nil, projected: nil, paceStatus: nil, suggestCompletion: false, linkedLineCount: 0,
        originalTargetAmount: nil, originalCurrency: nil, targetCurrency: nil, exchangeRate: nil, months: []
    )

    private struct Templates: TemplateServicing {
        let content: Content

        func getAllTemplates() async throws -> [BudgetTemplate] {
            switch content {
            case .loading: try await Task.sleep(for: .seconds(60)); return []
            case .empty: return []
            case .cancelled: throw APIError.networkError(URLError(.cancelled))
            case .loaded:
                return [BudgetTemplate(
                    id: "model", name: "Mois type", description: nil, userId: nil, isDefault: false,
                    createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
                )]
            }
        }

        func getTemplateLines(templateId _: String) async throws -> [TemplateLine] { [] }
        func getTemplate(id _: String) async throws -> BudgetTemplate { throw URLError(.unsupportedURL) }
        func checkTemplateUsage(id _: String) async throws -> TemplateUsageData { throw URLError(.unsupportedURL) }
        func deleteTemplate(id _: String) async throws { throw URLError(.unsupportedURL) }
    }
}
