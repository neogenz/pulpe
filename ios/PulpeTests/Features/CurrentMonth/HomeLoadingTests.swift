import Foundation
@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// The accueil while it loads, then with its month: a figure that jumps up is read twice.
@Suite(.serialized)
@MainActor
struct HomeLoadingTests {
    typealias Screen = ListPagesLoadingTests.Screen

    @Test(arguments: Screen.allCases)
    func nothingMoves_whenTheMonthLands(screen: Screen) async throws {
        let loading = try await Self.anchors(isLoaded: false, on: screen)
        let loaded = try await Self.anchors(isLoaded: true, on: screen)
        #expect(loading.lines.count == loaded.lines.count)
        // A bar stands in the middle of its line, a word hangs from its baseline.
        for (placeholder, text) in zip(loading.lines, loaded.lines) {
            #expect(abs(placeholder - text) <= 6, "\(loading.lines) then \(loaded.lines)")
        }
        #expect(abs(loading.card - loaded.card) <= 2, "« À faire » at \(loading.card) then \(loaded.card)")
    }

    // MARK: - Reading the screen

    /// The middle of each line down to « Le calcul », and the top of the « À faire » card.
    private struct Anchors { let lines: [Int]; let card: Int }

    private static func anchors(isLoaded: Bool, on screen: Screen) async throws -> Anchors {
        let shot = try await shot(isLoaded: isLoaded, on: screen)
        let isOpen = screen == .openDuo
        let paneWidth = isOpen ? Int((screen.size.width - screen.insets.right) * 0.48) : Int(screen.size.width)
        let top = Int(screen.insets.top) + 54
        // The figure, until when, the sentence's two lines, the pace's two on a page that scrolls, the link.
        let bands = shot.bands(columns: paneWidth / 2 - 60 ..< paneWidth / 2 + 60, from: top).prefix(isOpen ? 5 : 7)
        let link = try #require(bands.last)
        let card = isOpen
            ? shot.firstBlock(below: top, x: paneWidth + 44, rows: 40)
            : shot.firstBlock(below: link.upperBound + 14 + 150, x: 44, rows: 40)
        return try Anchors(lines: bands.map { ($0.lowerBound + $0.upperBound) / 2 }, card: #require(card))
    }

    private static func shot(isLoaded: Bool, on screen: Screen) async throws -> ScreenPixels {
        // Halfway through its period whatever the day the test runs: the sentence and the pace are both written.
        let now = Date()
        let payDay = (Calendar.current.component(.day, from: now) + 14) % 28 + 1
        let settings = UserSettingsStore(service: MockUserSettingsService(stubbedGetSettings: UserSettings(
            payDayOfMonth: payDay, currency: .chf, showCurrencySelector: false, locale: nil
        )))
        await settings.loadIfNeeded()
        let store = CurrentMonthStore()
        store.setPayDay(payDay)
        if isLoaded { populate(store, payDay: payDay, now: now) } else { store.prepareLoadingForTesting() }
        FirstTransactionTracker.shared.answerForTesting(hasTransaction: true)

        let window = try HostedScreen(
            showing: NavigationStack { CurrentMonthView() }
                .environment(AppState())
                .environment(store)
                .environment(BudgetListStore(budgetService: MockBudgetService()))
                .environment(settings)
                .environment(SavingsGoalStore(service: MockSavingsGoalService()))
                .environment(TagStore())
                .environment(AssetStore())
                .environment(ToastManager())
                .environment(UIPreferencesState())
                .environment(AppVersionStore())
                .environment(WhatsNewStore())
                .environment(DashboardStore())
                .environment(\._accessibilityReduceMotion, true),
            size: screen.size, insets: screen.insets, sizeClass: screen == .openDuo ? .regular : .compact
        )
        defer { window.close() }
        try await Task.sleep(for: .milliseconds(1_200))
        return try window.pixels(paperRow: Int(screen.insets.top) + 54)
    }

    /// Off its plan since a repair five days ago, as most months are.
    private static func populate(_ store: CurrentMonthStore, payDay: Int, now: Date) {
        let period = BudgetPeriodCalculator.periodForDate(now, payDayOfMonth: payDay)
        let repairDay = now.addingTimeInterval(-5 * 86_400)
        store.populateForTesting(
            budget: TestDataFactory.createBudget(month: period.month, year: period.year),
            budgetLines: [
                TestDataFactory.createBudgetLine(id: "salary", amount: 5_000, kind: .income, isChecked: true),
                TestDataFactory.createBudgetLine(id: "rent", name: "Loyer", amount: 2_500),
            ],
            transactions: [Transaction(
                id: "repair", budgetId: "test-budget-1", budgetLineId: nil, name: "Réparation", amount: 300,
                kind: .expense, transactionDate: repairDay, category: nil, checkedAt: repairDay,
                createdAt: repairDay, updatedAt: repairDay
            )],
            isFresh: true
        )
    }
}
