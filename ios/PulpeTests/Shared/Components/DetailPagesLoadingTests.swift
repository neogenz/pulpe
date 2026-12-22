@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// A month's, a goal's and a model's page while they load, then with their data.
@Suite(.serialized)
@MainActor
struct DetailPagesLoadingTests {
    typealias Screen = ListPagesLoadingTests.Screen
    enum Page: CaseIterable { case month, goal, goalWithDeadline, model }

    @Test(arguments: Page.allCases, Screen.allCases)
    func theFirstSectionStaysPut_whenThePageLands(page: Page, screen: Screen) async throws {
        let loading = try await Self.firstCard(of: page, isLoaded: false, on: screen)
        let loaded = try await Self.firstCard(of: page, isLoaded: true, on: screen)
        #expect(abs(loading - loaded) <= 2, "\(loading) then \(loaded)")
    }

    /// Read down the cards' trailing side, where nothing over them is as tall as a row.
    private static func firstCard(of page: Page, isLoaded: Bool, on screen: Screen) async throws -> Int {
        let window = try await window(on: page, isLoaded: isLoaded, screen: screen)
        defer { window.close() }
        let shot = try window.pixels(paperRow: Int(screen.insets.top) + 54)
        let x = Int(screen.size.width - screen.insets.right) - 44
        return try #require(shot.firstBlock(below: Int(screen.insets.top) + 54, x: x, rows: 50))
    }

    static func window(on page: Page, isLoaded: Bool, screen: Screen) async throws -> HostedScreen {
        BudgetDetailCache.shared.invalidateAll()
        let goal = goal(targetDate: page == .goalWithDeadline ? "2099-01-01" : nil)
        let goals = MockSavingsGoalService()
        goals.stubbedGoals = [goal]
        let goalStore = SavingsGoalStore(service: goals)
        await goalStore.forceRefresh()
        let detail = Group {
            switch page {
            case .month: BudgetDetailsView(budgetId: "month", budgetService: Months(isLoaded: isLoaded))
            case .goal, .goalWithDeadline: SavingsGoalDetailView(goal: goal, service: goals)
            case .model: TemplateDetailsView(templateId: "model", templateService: Models(isLoaded: isLoaded))
            }
        }
        if isLoaded { goals.stubbedProgress = progress(of: goal) } else { goals.holdsProgress = true }
        let hosted = Group {
            if screen == .openDuo {
                ListBesideDetail(path: .constant(NavigationPath())) { Color.appBackground } detail: { detail }
            } else {
                NavigationStack { detail }
            }
        }
        let window = try HostedScreen(
            showing: hosted
                .environment(AppState())
                .environment(BudgetDetailsRouter())
                .environment(BudgetListStore(budgetService: MockBudgetService()))
                .environment(goalStore)
                .environment(UserSettingsStore())
                .environment(CurrentMonthStore())
                .environment(DashboardStore())
                .environment(AssetStore())
                .environment(TagStore())
                .environment(FeatureFlagsStore())
                .environment(ToastManager())
                .environment(\._accessibilityReduceMotion, true),
            size: screen.size, insets: screen.insets, sizeClass: screen == .openDuo ? .regular : .compact
        )
        // Past the skeleton's shortest stay and the fade that follows.
        try await Task.sleep(for: .milliseconds(1_200))
        return window
    }

    // MARK: - What the pages read

    private static func goal(targetDate: String?) -> SavingsGoal {
        SavingsGoal(
            id: "goal", userId: "user", name: "Vacances", targetAmount: 1_200, targetDate: targetDate,
            status: .active, createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
        )
    }

    /// 100 set aside this month, not yet pointed.
    private static func progress(of goal: SavingsGoal) -> SavingsGoalProgress {
        let now = Calendar.current.dateComponents([.month, .year], from: Date())
        let month = SavingsGoalPlanMonth(
            month: now.month ?? 1, year: now.year ?? 0, state: .current, isLocked: false, hasBudget: true,
            isProvisionable: true, plannedAmount: 100, confirmedAmount: 0, plannedCumulative: 400,
            confirmedCumulative: 300,
            lines: [SavingsGoalPlanLine(budgetLineId: "trip", amount: 100, checkedAt: nil, isManuallyAdjusted: false)]
        )
        return TestDataFactory.createGoalProgress(confirmed: 300, targetDate: goal.targetDate, months: [month])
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
            [("salary", Decimal(900), TransactionKind.income), ("rent", 500, .expense)].map {
                TemplateLine(
                    id: $0.0, templateId: templateId, name: $0.0, amount: $0.1, kind: $0.2, recurrence: .fixed,
                    description: "", createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
                )
            }
        }

        func getAllTemplates() async throws -> [BudgetTemplate] { [] }
        func checkTemplateUsage(id _: String) async throws -> TemplateUsageData { throw URLError(.unsupportedURL) }
        func deleteTemplate(id _: String) async throws { throw URLError(.unsupportedURL) }
    }
}
