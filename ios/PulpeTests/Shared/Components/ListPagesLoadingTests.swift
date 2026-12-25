@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// The root pages while they load, once loaded and with nothing in them.
@Suite(.serialized)
@MainActor
struct ListPagesLoadingTests {
    enum Page: CaseIterable {
        case budgets, goals, models, netWorth

        /// Those the open Duo keeps beside the page they open.
        static let lists: [Page] = [.budgets, .goals, .models]
    }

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

    @Test(arguments: Page.lists, Screen.allCases)
    func nothingMoves_whenTheListLands(page: Page, screen: Screen) async throws {
        let loading = try await Self.anchors(of: page, .loading, on: screen)
        let loaded = try await Self.anchors(of: page, .loaded, on: screen)
        #expect(abs(loading.title - loaded.title) <= 2, "\(loading) then \(loaded)")
        #expect(abs(loading.firstBlock - loaded.firstBlock) <= 1, "\(loading) then \(loaded)")
    }

    @Test(arguments: Page.allCases, Screen.allCases)
    func anEmptyPage_keepsTheTitleWhereAListPutsIt(page: Page, screen: Screen) async throws {
        let empty = try await Self.anchors(of: page, .empty, on: screen)
        let loaded = try await Self.anchors(of: page, .loaded, on: screen)
        #expect(abs(empty.title - loaded.title) <= 2, "\(empty) then \(loaded)")
    }

    /// Two half-width tiles cut the names, and their words in the middle.
    @Test(arguments: [Content.loading, .loaded])
    func atTheLargestTexts_theGoalsTakeTheWholeWidth(content: Content) async throws {
        for (size, isWhole) in [(DynamicTypeSize.large, false), (.accessibility3, true)] {
            let shot = try await Self.shot(
                of: NavigationStack { SavingsGoalsListView() }.dynamicTypeSize(size), content, on: .iPhone
            )
            let title = try #require(shot.firstInk(columns: 26..<130)).upperBound
            let tile = try #require(shot.firstBlock(below: title + 1, x: 44, rows: 60))
            // Over the name: the middle of the page is the tile itself, or the gap between two.
            let isSame = zip(shot.color(x: 44, y: tile + 8), shot.color(x: shot.width / 2, y: tile + 8))
                .allSatisfy { abs($0 - $1) <= 3 }
            #expect(isSame == isWhole, "\(size)")
        }
    }

    @Test func pullingTheGoalsDown_readsTheirProgressionsAgain() async throws {
        let goals = MockSavingsGoalService()
        goals.stubbedGoals = [Self.goal]
        goals.stubbedProgress = TestDataFactory.createGoalProgress(confirmed: 300)
        let store = SavingsGoalStore(service: goals)
        await store.forceRefresh()
        let defaults = try #require(UserDefaults(suiteName: "ListPagesLoadingTests"))
        defaults.set(true, forKey: SavingsGoalsIntroGate.storageKey)
        let window = try HostedScreen(
            showing: NavigationStack { SavingsGoalsListView() }
                .environment(AppState())
                .environment(store)
                .environment(UserSettingsStore())
                .environment(UIPreferencesState())
                .defaultAppStorage(defaults),
            size: Screen.iPhone.size, insets: Screen.iPhone.insets
        )
        defer { window.close() }
        await waitForCondition(timeout: .seconds(5), "the page reads them as it opens") {
            goals.getProgressCallCount == 1
        }
        try window.pullToRefresh()
        await waitForCondition(timeout: .seconds(5), "pulling reads them again") { goals.getProgressCallCount == 2 }
    }

    /// Nothing to pick yet: the page that is coming, or bare paper, never « Choisis un mois ».
    @Test(arguments: Page.lists)
    func besideTheList_theComingPageThenBarePaper(page: Page) async throws {
        for content in [Content.loading, .empty] {
            let tab = Group {
                switch page {
                case .budgets: BudgetsTab()
                case .goals: SavingsGoalsTab()
                case .models: TemplatesTab(templateService: Templates(content: content))
                case .netWorth: EmptyView()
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
        let isOpen = screen == .openDuo && page != .netWorth
        let list = Group {
            switch page {
            case .budgets: BudgetListView(selectsInPlace: isOpen, selectedBudgetId: isOpen ? "current" : nil)
            case .goals: SavingsGoalsListView(selectedGoalId: isOpen ? "goal" : nil, onSelect: isOpen ? { _ in } : nil)
            case .models: TemplateListView(selectedTemplateId: isOpen ? .constant("model") : nil, viewModel: models)
            case .netWorth: NetWorthView()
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
        // Only what the page has read is dark ink under its title: still loading, it would compare to itself.
        try #require(
            shot.hasInk(columns: 0..<shot.width, rows: title + 1..<shot.height) == (content != .loading)
        )
        // Past a block's rounded corner, and taller than a line of text.
        let firstBlock = try #require(shot.firstBlock(below: title + 1, x: 44, rows: 40))
        return Anchors(title: title, firstBlock: firstBlock)
    }

    private static func shot(of view: some View, _ content: Content, on screen: Screen) async throws -> ScreenPixels {
        let months = MockBudgetService()
        months.stubbedSparse = content == .empty ? [] : Self.months
        let goals = MockSavingsGoalService()
        goals.stubbedGoals = content == .empty ? [] : [Self.goal]
        // Read, the page writes « 300 mis de côté » where its placeholder stood.
        goals.stubbedProgress = TestDataFactory.createGoalProgress(confirmed: 300)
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
        let assets = MockAssetService()
        if content == .empty { assets.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [], categories: []) }
        let assetStore = AssetStore(service: assets)
        if content != .loading { await assetStore.forceRefresh() }

        let defaults = try #require(UserDefaults(suiteName: "ListPagesLoadingTests"))
        defaults.set(true, forKey: SavingsGoalsIntroGate.storageKey)
        defaults.set(true, forKey: NetWorthIntroGate.storageKey)
        let hosted = view
            .environment(AppState())
            .environment(budgetStore)
            .environment(goalStore)
            .environment(UserSettingsStore())
            .environment(UIPreferencesState())
            .environment(CurrentMonthStore())
            .environment(assetStore)
            .environment(FeatureFlagsStore())
            .environment(ToastManager())
            .defaultAppStorage(defaults)
            // Without its shimmer a placeholder is as dark as it gets, its card's shadow too.
            .environment(\._accessibilityReduceMotion, true)
        let window = try HostedScreen(
            showing: hosted, size: screen.size, insets: screen.insets,
            sizeClass: screen == .openDuo ? .regular : .compact
        )
        defer { window.close() }
        return try await window.settledPixels(staysLoading: content == .loading)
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

    actor Reads {
        private(set) var count = 0
        func add() { count += 1 }
    }

    struct Templates: TemplateServicing {
        let content: Content
        let lineReads = Reads()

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

        func getTemplateLines(templateId: String) async throws -> [TemplateLine] {
            await lineReads.add()
            return Self.lines(of: templateId)
        }

        /// 900 in, 500 out: 400 left to spend.
        static func lines(of templateId: String) -> [TemplateLine] {
            [("salary", Decimal(900), TransactionKind.income), ("rent", 500, .expense)].map {
                TemplateLine(
                    id: $0.0, templateId: templateId, name: $0.0, amount: $0.1, kind: $0.2, recurrence: .fixed,
                    description: "", createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
                )
            }
        }

        func getTemplate(id _: String) async throws -> BudgetTemplate { throw URLError(.unsupportedURL) }
        func checkTemplateUsage(id _: String) async throws -> TemplateUsageData { throw URLError(.unsupportedURL) }
        func deleteTemplate(id _: String) async throws { throw URLError(.unsupportedURL) }
    }
}
