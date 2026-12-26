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

    /// Off its plan since a repair, as most months are; the same with amounts hidden, so no pace;
    /// with a forecast overrun, so no sentence at all; or short, so a button in its place.
    enum Month: CaseIterable { case offPlan, amountsHidden, overrun, short }

    @Test(arguments: Screen.allCases, Month.allCases)
    func nothingMoves_whenTheMonthLands(screen: Screen, month: Month) async throws {
        // Seen once, the month tells the next launch what to leave room for.
        let loaded = try await Self.anchors(of: month, isLoaded: true, on: screen)
        let loading = try await Self.anchors(of: month, isLoaded: false, on: screen)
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

    private static func anchors(of month: Month, isLoaded: Bool, on screen: Screen) async throws -> Anchors {
        let shot = try await shot(of: month, isLoaded: isLoaded, on: screen)
        let isOpen = screen == .openDuo
        let paneWidth = isOpen ? Int((screen.size.width - screen.insets.right) * 0.48) : Int(screen.size.width)
        let top = Int(screen.insets.top) + 54
        // The figure, until when, the sentence's two lines, the pace's two on a page that scrolls, the link.
        let followUp = switch month {
        case .overrun: 0
        case .short: 1
        case .amountsHidden: 2
        case .offPlan: isOpen ? 2 : 4
        }
        // Hidden, the figure's blur runs into the line under it: one band, and both are left out.
        let isBlurred = month == .amountsHidden
        let bands = shot.bands(columns: paneWidth / 2 - 60 ..< paneWidth / 2 + 60, from: top)
            .prefix((isBlurred && isLoaded ? 2 : 3) + followUp)
            .dropFirst(isBlurred ? (isLoaded ? 1 : 2) : 0)
        let link = try #require(bands.last)
        let card = isOpen
            ? shot.firstBlock(below: top, x: paneWidth + 44, rows: 40)
            : shot.firstBlock(below: link.upperBound + 14 + 150, x: 44, rows: 40)
        return try Anchors(lines: bands.map { ($0.lowerBound + $0.upperBound) / 2 }, card: #require(card))
    }

    private static func shot(of month: Month, isLoaded: Bool, on screen: Screen) async throws -> ScreenPixels {
        // Halfway through its period whatever the day the test runs: the sentence and the pace are both written.
        let now = Date()
        let payDay = (Calendar.current.component(.day, from: now) + 14) % 28 + 1
        let settings = UserSettingsStore(service: MockUserSettingsService(stubbedGetSettings: UserSettings(
            payDayOfMonth: payDay, currency: .eur, showCurrencySelector: false, locale: nil
        )))
        await settings.loadIfNeeded()
        let store = CurrentMonthStore()
        store.setPayDay(payDay)
        if isLoaded { populate(store, with: month, payDay: payDay, now: now) } else { store.prepareLoadingForTesting() }
        FirstTransactionTracker.shared.answerForTesting(hasTransaction: true)

        let defaults = try #require(UserDefaults(suiteName: "HomeLoadingTests"))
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
                .environment(\.amountsHidden, month == .amountsHidden)
                .environment(\.requestSavingsWithdrawal) { _ in }
                .defaultAppStorage(defaults)
                .environment(\._accessibilityReduceMotion, true),
            size: screen.size, insets: screen.insets, sizeClass: screen == .openDuo ? .regular : .compact
        )
        defer { window.close() }
        return try await window.settledPixels(paperRow: Int(screen.insets.top) + 54, staysLoading: !isLoaded)
    }

    /// Small amounts in euros: the pace holds on two lines whatever the date it ends on, where the
    /// folded Duo gives larger ones a third some forty days a year.
    private static func populate(_ store: CurrentMonthStore, with month: Month, payDay: Int, now: Date) {
        let period = BudgetPeriodCalculator.periodForDate(now, payDayOfMonth: payDay)
        let repairDay = now.addingTimeInterval(-5 * 86_400)
        store.populateForTesting(
            budget: TestDataFactory.createBudget(month: period.month, year: period.year),
            budgetLines: [
                TestDataFactory.createBudgetLine(id: "salary", amount: 900, kind: .income, isChecked: true),
                TestDataFactory.createBudgetLine(id: "rent", name: "Loyer", amount: 500),
                TestDataFactory.createBudgetLine(id: "car", name: "Voiture", amount: 20),
            ],
            transactions: [Transaction(
                id: "repair", budgetId: "test-budget-1", budgetLineId: month == .overrun ? "car" : nil,
                name: "Réparation", amount: month == .short ? 500 : 50, kind: .expense,
                transactionDate: repairDay, category: nil,
                checkedAt: repairDay, createdAt: repairDay, updatedAt: repairDay
            )],
            isFresh: true
        )
    }
}
