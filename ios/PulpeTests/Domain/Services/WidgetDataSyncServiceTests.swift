import Foundation
@testable import Pulpe
import Testing

@Suite("WidgetDataSyncService — settings resolution")
struct WidgetDataSyncServiceTests {
    @Test func resolveSettings_bothNil_usesInjectedUserSettingsService() async {
        // Arrange — mock returns EUR + payDay 15 so we can distinguish from defaults.
        let mockService = MockUserSettingsService(
            stubbedGetSettings: UserSettings(
                payDayOfMonth: 15,
                currency: .eur,
                showCurrencySelector: false,
                locale: nil
            )
        )
        let sut = WidgetDataSyncService(userSettingsService: mockService)

        // Act
        let resolved = await sut.resolveSettings(payDayOfMonth: nil, currency: nil)

        // Assert — the injected mock was called, and its stubbed payDay + currency propagated.
        #expect(resolved.payDayOfMonth == 15)
        #expect(resolved.currency == .eur)
        #expect(await mockService.getSettingsCallCount == 1)
    }

    @Test func resolveSettings_payDayNil_currencyExplicit_fetchesPayDayFromSettings() async {
        // Arrange — settings supply the missing payDay; explicit currency still wins.
        let mockService = MockUserSettingsService(
            stubbedGetSettings: UserSettings(
                payDayOfMonth: 25,
                currency: .eur,
                showCurrencySelector: false,
                locale: nil
            )
        )
        let sut = WidgetDataSyncService(userSettingsService: mockService)

        // Act
        let resolved = await sut.resolveSettings(payDayOfMonth: nil, currency: .chf)

        // Assert
        #expect(resolved.payDayOfMonth == 25)
        #expect(resolved.currency == .chf)
        #expect(await mockService.getSettingsCallCount == 1)
    }

    @Test func resolveSettings_bothExplicit_skipsUserSettingsFetch() async {
        // Arrange
        let mockService = MockUserSettingsService()
        let sut = WidgetDataSyncService(userSettingsService: mockService)

        // Act
        let resolved = await sut.resolveSettings(payDayOfMonth: 5, currency: .eur)

        // Assert — caller-provided values short-circuit the settings fetch entirely.
        #expect(resolved.payDayOfMonth == 5)
        #expect(resolved.currency == .eur)
        #expect(await mockService.getSettingsCallCount == 0)
    }
}

@Suite("WidgetDataSyncService — rolling months and lines to point")
struct WidgetDataSyncContentTests {
    private func date(_ year: Int, _ month: Int, _ day: Int) throws -> Date {
        try #require(Calendar.current.date(from: DateComponents(year: year, month: month, day: day, hour: 12)))
    }

    private func budget(month: Int, year: Int, remaining: Decimal = 100) -> BudgetWithDetails {
        BudgetWithDetails(
            id: "b-\(month)-\(year)", month: month, year: year, description: "", templateId: "t",
            endingBalance: nil, rollover: 0, remaining: remaining, previousBudgetId: nil,
            transactions: [], budgetLines: [], createdAt: TestDataFactory.fixedDate,
            updatedAt: TestDataFactory.fixedDate
        )
    }

    // MARK: - upcomingMonths

    @Test func upcomingMonths_startsAtCurrentMonthAndCrossesTheYear() throws {
        let budgets = [budget(month: 12, year: 2026, remaining: 42), budget(month: 1, year: 2027)]

        let months = WidgetDataSyncService.upcomingMonths(
            from: budgets, now: try date(2026, 12, 15), payDayOfMonth: nil
        )

        #expect(months.map(\.month) == [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
        #expect(months.map(\.year) == [2026] + Array(repeating: 2027, count: 11))
        #expect(months.map(\.isCurrentMonth) == [true] + Array(repeating: false, count: 11))
        #expect(months[0].available == 42)
    }

    @Test func upcomingMonths_withoutBudget_hasPlaceholderIdAndNoAmount() throws {
        let months = WidgetDataSyncService.upcomingMonths(
            from: [budget(month: 12, year: 2026)], now: try date(2026, 12, 15), payDayOfMonth: nil
        )

        #expect(months[8].id == "no-budget-8-2027")
        #expect(months[8].available == nil)
    }

    @Test func upcomingMonths_payDayPassed_startsAtNextPeriod() throws {
        let months = WidgetDataSyncService.upcomingMonths(
            from: [], now: try date(2026, 12, 27), payDayOfMonth: 25
        )

        #expect(months.first?.month == 1)
        #expect(months.first?.year == 2027)
        #expect(months.last?.month == 12)
        #expect(months.last?.year == 2027)
    }

    // MARK: - toPoint

    private func details(
        month: Int = 12,
        year: Int = 2026,
        lines: [BudgetLine],
        transactions: [Transaction] = [],
        separated: [SeparatedAccountMovements] = [],
        checkingDays: [String: Int]? = nil
    ) -> BudgetDetails {
        BudgetDetails(
            budget: TestDataFactory.createBudget(month: month, year: year),
            transactions: transactions,
            budgetLines: lines,
            separatedAccounts: separated,
            checkingDays: checkingDays
        )
    }

    @Test func toPoint_followsTheAppOrderAndCountsEverything() throws {
        var withdrawal = TestDataFactory.createBudgetLine(id: "withdrawal", kind: .income)
        withdrawal.sourceSavingsGoalId = "goal"
        let separatedLine = TestDataFactory.createBudgetLine(id: "separated", accountId: "acc")
        let details = details(
            lines: [
                TestDataFactory.createBudgetLine(id: "expense", kind: .expense),
                TestDataFactory.createBudgetLine(id: "income", kind: .income),
                TestDataFactory.createBudgetLine(id: "rollover", isRollover: true),
                TestDataFactory.createBudgetLine(id: "pointed", isChecked: true),
                withdrawal
            ],
            transactions: [
                TestDataFactory.createTransaction(id: "allocated", budgetLineId: "expense"),
                TestDataFactory.createTransaction(id: "free")
            ],
            separated: [
                SeparatedAccountMovements(
                    accountId: "acc", accountName: "Compte", budgetLines: [separatedLine], transactions: []
                )
            ]
        )

        let result = WidgetDataSyncService.toPoint(
            details: details, payDayOfMonth: nil, now: try date(2026, 12, 15)
        )

        #expect(result.items.map(\.id) == ["free", "allocated", "income", "expense"])
        #expect(result.items.map(\.origin) == [.movement, .movement, .forecast, .forecast])
        // 2 movements + income + expense + planned withdrawal + the separated line.
        #expect(result.count == 6)
    }

    @Test func toPoint_keepsFiveItemsButCountsAll() throws {
        let lines = (1...7).map { TestDataFactory.createBudgetLine(id: "line-\($0)") }

        let result = WidgetDataSyncService.toPoint(
            details: details(lines: lines), payDayOfMonth: nil, now: try date(2026, 12, 15)
        )

        #expect(result.items.count == 5)
        #expect(result.count == 7)
    }

    @Test func toPoint_expectedDayIsTheDayOfTheCalendarMonth() throws {
        // payDay 25: the January period starts on December 25, so period day 8 is January 1.
        let details = details(
            month: 1, year: 2027, lines: [TestDataFactory.createBudgetLine(id: "rent")], checkingDays: ["rent": 8]
        )

        let result = WidgetDataSyncService.toPoint(
            details: details, payDayOfMonth: 25, now: try date(2026, 12, 27)
        )

        #expect(result.items.first?.expectedDay == 1)
    }
}
