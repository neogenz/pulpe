@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// A month's, a goal's and a model's page while they load, then with their data.
@Suite(.serialized)
@MainActor
struct DetailPagesLoadingTests {
    typealias Screen = ListPagesLoadingTests.Screen
    enum Page: CaseIterable {
        case month, model
        /// Goals opened before the list has read their progression.
        case goal, goalWithDeadline, unreadPausedGoal, unreadLateGoal, unreadGoalDueThisMonth
        case unreadGoalWithoutTarget, unreadGoalWithinOneMonthToCome
        /// Goals the list has read: the page to come has other lines.
        case reachedGoal, lateGoal, pausedGoal, goalWithoutTarget

        var isRead: Bool { [.reachedGoal, .lateGoal, .pausedGoal, .goalWithoutTarget].contains(self) }
        var hasTarget: Bool { self != .goalWithoutTarget && self != .unreadGoalWithoutTarget }
    }

    @Test(arguments: Page.allCases, Screen.allCases)
    func theFirstSectionStaysPut_whenThePageLands(page: Page, screen: Screen) async throws {
        let loading = try await Self.firstCard(of: page, isLoaded: false, on: screen)
        let loaded = try await Self.firstCard(of: page, isLoaded: true, on: screen)
        #expect(abs(loading - loaded) <= 2, "\(loading) then \(loaded)")
    }

    /// Paid on the 25th, 26 November is already December: a goal due on 20 November is late. On the
    /// calendar it is due this month, neither late nor with months left.
    @Test(arguments: [(25, "2026-11-20", -1), (nil, "2026-11-20", 0), (25, "2026-11-25", 0), (25, "2026-12-25", 1)])
    func theDeadline_isCountedInBudgetMonths(payDay: Int?, deadline: String, months: Int) throws {
        let date = try #require(SavingsGoalDateFormatter.parse(deadline))
        let today = try #require(SavingsGoalDateFormatter.parse("2026-11-26"))
        #expect(SavingsGoalDetailSkeletonView.monthsToDeadline(date, on: today, payDayOfMonth: payDay) == months)
    }

    /// The lines break where they fit there: the sections may move, but by less than two lines.
    @Test(arguments: [Page.month, .model, .goalWithDeadline])
    func atTheLargestTexts_theFirstSectionStaysClose(page: Page) async throws {
        let loading = try await Self.firstCard(of: page, isLoaded: false, on: .iPhone, textSize: .accessibility3)
        let loaded = try await Self.firstCard(of: page, isLoaded: true, on: .iPhone, textSize: .accessibility3)
        #expect(abs(loading - loaded) < 96, "\(loading) then \(loaded)")
    }

    /// On the folded Duo a bar has no height until its title comes: the page went down with it.
    @Test(arguments: [Page.month, .model])
    func theBarNamesThePage_whileItLoads(page: Page) async throws {
        let window = try await Self.window(on: page, isLoaded: false, screen: .iPhone)
        defer { window.close() }
        let shot = try await window.settledPixels(paperRow: Self.top(of: .iPhone), staysLoading: true)
        let bar = Int(Screen.iPhone.insets.top)..<Self.top(of: .iPhone)
        #expect(shot.hasInk(columns: 150..<240, rows: bar))
    }

    private static func top(of screen: Screen) -> Int { Int(screen.insets.top) + 54 }

    /// Read down the cards' trailing side, where nothing over them is as tall as a row.
    private static func firstCard(
        of page: Page, isLoaded: Bool, on screen: Screen, textSize: DynamicTypeSize = .large
    ) async throws -> Int {
        let window = try await window(on: page, isLoaded: isLoaded, screen: screen, textSize: textSize)
        defer { window.close() }
        let top = top(of: screen)
        let shot = try await window.settledPixels(paperRow: top, staysLoading: !isLoaded)
        let trailing = Int(screen.size.width - screen.insets.right)
        let card = try #require(shot.firstBlock(below: top, x: trailing - 44, rows: 50))
        // Only the page's own figure is dark ink: a page still loading would compare to itself.
        try #require(shot.hasInk(columns: 0..<trailing, rows: top..<card) == isLoaded)
        return card
    }

    static func window(
        on page: Page, isLoaded: Bool, screen: Screen, textSize: DynamicTypeSize = .large
    ) async throws -> HostedScreen {
        let goal = goal(for: page)
        let goals = MockSavingsGoalService()
        goals.stubbedGoals = [goal]
        let goalStore = SavingsGoalStore(service: goals)
        await goalStore.forceRefresh()
        goals.stubbedProgress = progress(of: goal, for: page)
        if page.isRead { await goalStore.refreshProgress() }
        goals.holdsProgress = !isLoaded
        let months = MockBudgetService()
        months.stubbedSparse = [TestDataFactory.createBudgetSparse(id: "month", month: 12, year: 2026)]
        let budgetStore = BudgetListStore(budgetService: months)
        await budgetStore.forceRefresh()
        // The month opens on the filter last saved, by another suite too: cleared once nothing else can run
        // before the page reads it.
        ProjectionTestStack.resetEnvironment()
        let detail = Group {
            switch page {
            case .month: BudgetDetailsView(budgetId: "month", budgetService: Months(isLoaded: isLoaded))
            case .model:
                TemplateDetailsView(
                    templateId: "model", listedName: "Mois type", templateService: Models(isLoaded: isLoaded)
                )
            default: SavingsGoalDetailView(goal: goal, service: goals)
            }
        }
        let hosted = Group {
            if screen == .openDuo {
                ListBesideDetail(path: .constant(NavigationPath())) { Color.appBackground } detail: { detail }
            } else {
                NavigationStack { detail }
            }
        }
        return try HostedScreen(
            showing: hosted
                .environment(AppState())
                .environment(BudgetDetailsRouter())
                .environment(budgetStore)
                .environment(goalStore)
                .environment(UserSettingsStore())
                .environment(CurrentMonthStore())
                .environment(DashboardStore())
                .environment(AssetStore())
                .environment(TagStore())
                .environment(FeatureFlagsStore())
                .environment(ToastManager())
                .environment(\._accessibilityReduceMotion, true)
                .dynamicTypeSize(textSize),
            size: screen.size, insets: screen.insets, sizeClass: screen == .openDuo ? .regular : .compact
        )
    }

    // MARK: - What the pages read

    private static func goal(for page: Page) -> SavingsGoal {
        let targetDate: String? = switch page {
        case .goalWithDeadline: "2099-01-01"
        case .lateGoal, .unreadLateGoal: "2020-01-01"
        case .unreadGoalDueThisMonth: SavingsGoalDateFormatter.string(from: Date())
        case .unreadGoalWithinOneMonthToCome: "2099-07-20"
        default: nil
        }
        return SavingsGoal(
            id: "goal", userId: "user", name: "Vacances",
            targetAmount: page.hasTarget ? 1_200 : nil, targetDate: targetDate,
            status: [.pausedGoal, .unreadPausedGoal].contains(page) ? .paused : .active,
            createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate,
            startDate: page == .unreadGoalWithinOneMonthToCome ? "2099-07-01" : nil
        )
    }

    /// 100 set aside this month, not yet pointed.
    private static func progress(of goal: SavingsGoal, for page: Page) -> SavingsGoalProgress {
        let now = Calendar.current.dateComponents([.month, .year], from: Date())
        let month = SavingsGoalPlanMonth(
            month: now.month ?? 1, year: now.year ?? 0, state: .current, isLocked: false,
            isContributionEligible: page != .unreadGoalWithinOneMonthToCome, hasBudget: true, isProvisionable: true,
            plannedAmount: 100, confirmedAmount: 0, plannedCumulative: 400, confirmedCumulative: 300,
            lines: [SavingsGoalPlanLine(budgetLineId: "trip", amount: 100, checkedAt: nil, isManuallyAdjusted: false)]
        )
        let endsInItsFirstMonth = [.unreadGoalDueThisMonth, .unreadGoalWithinOneMonthToCome].contains(page)
        return TestDataFactory.createGoalProgress(
            confirmed: page == .reachedGoal ? 1_200 : 300, targetAmount: goal.targetAmount,
            targetDate: goal.targetDate, isOverdue: [.lateGoal, .unreadLateGoal].contains(page),
            suggestCompletion: page == .reachedGoal, monthsRemaining: endsInItsFirstMonth ? 1 : 8,
            months: [month]
        )
    }

    private struct Months: BudgetServicing {
        let isLoaded: Bool

        func getBudgetWithDetails(id: String) async throws -> BudgetDetails {
            if !isLoaded { try await Task.sleep(for: .seconds(60)) }
            let now = Calendar.current.dateComponents([.month, .year], from: Date())
            return BudgetDetails(
                budget: TestDataFactory.createBudget(id: id, month: now.month ?? 1, year: now.year ?? 0),
                transactions: [],
                budgetLines: [
                    TestDataFactory.createBudgetLine(id: "salary", budgetId: id, amount: 900, kind: .income),
                    TestDataFactory.createBudgetLine(id: "rent", budgetId: id, amount: 500),
                ]
            )
        }

        func getBudgetsSparse(fields _: String, limit _: Int?, year _: Int?) async throws -> [BudgetSparse] { [] }
        func getDeletionImpact(id _: String) async throws -> BudgetDeletionImpact { throw URLError(.unsupportedURL) }
        func deleteBudget(id _: String, confirmLinks _: Bool) async throws { throw URLError(.unsupportedURL) }
    }

    private struct Models: TemplateServicing {
        let isLoaded: Bool

        func getTemplate(id: String) async throws -> BudgetTemplate {
            if !isLoaded { try await Task.sleep(for: .seconds(60)) }
            return BudgetTemplate(
                id: id, name: "Mois type", description: nil, userId: nil, isDefault: false,
                createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
            )
        }

        func getTemplateLines(templateId: String) async throws -> [TemplateLine] {
            ListPagesLoadingTests.Templates.lines(of: templateId)
        }

        func getAllTemplates() async throws -> [BudgetTemplate] { [] }
        func checkTemplateUsage(id _: String) async throws -> TemplateUsageData { throw URLError(.unsupportedURL) }
        func deleteTemplate(id _: String) async throws { throw URLError(.unsupportedURL) }
    }
}
