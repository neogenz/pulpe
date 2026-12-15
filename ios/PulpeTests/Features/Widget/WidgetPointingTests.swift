import Foundation
@testable import Pulpe
import Testing

@Suite(.serialized)
@MainActor
struct WidgetPointingTests {
    private let budgetLines = MockBudgetLineService()
    private let transactions = MockTransactionService()
    private let coordinator = WidgetDataCoordinator(appGroupId: "widget-pointing-tests-\(UUID().uuidString)")
    private let center = NotificationCenter()
    private let reloaded = LockedBox<[String]>([])

    private func item(_ id: String, _ origin: WidgetToPointItem.Origin, checked: Bool = false) -> WidgetToPointItem {
        WidgetToPointItem(
            id: id, origin: origin, name: id, amount: 10, kind: .expense, expectedDay: nil, isChecked: checked
        )
    }

    private func seedCache(checked: Set<String> = []) {
        coordinator.save(WidgetDataCache(
            currentMonth: nil,
            upcomingMonths: [],
            lastUpdated: Date(),
            toPoint: [
                item("rent", .forecast, checked: checked.contains("rent")),
                item("coffee", .movement),
                item("tax", .forecast)
            ],
            toPointCount: 22
        ))
    }

    private func makeSUT(hasAccess: Bool = true) -> WidgetPointingService {
        let reloaded = reloaded
        return WidgetPointingService(
            budgetLines: budgetLines,
            transactions: transactions,
            coordinator: coordinator,
            hasAccess: { hasAccess },
            reloadWidget: { kind in reloaded.append(kind) },
            notificationCenter: center
        )
    }

    private func cache() throws -> WidgetDataCache { try #require(coordinator.load()) }

    @Test func pointingAForecast_checksItLowersTheCountReloadsAndNotifies() async throws {
        seedCache()
        budgetLines.stubbedToggle = TestDataFactory.createBudgetLine(id: "rent", isChecked: true)
        let notified = LockedBox<Int>(0)
        let token = center.addObserver(forName: .widgetItemPointed, object: nil, queue: nil) { _ in
            notified.set(Thread.isMainThread ? 1 : -1)
        }
        defer { center.removeObserver(token) }

        try await makeSUT().point(id: "rent", origin: .forecast, checked: true)

        #expect(budgetLines.toggledIds == ["rent"])
        let saved = try cache()
        #expect(saved.toPoint.first { $0.id == "rent" }?.isChecked == true)
        #expect(saved.toPointCount == 21)
        #expect(reloaded.value == ["CurrentMonthWidget"])
        #expect(notified.value == 1)
    }

    @Test func pointingAMovement_usesTheTransactionService() async throws {
        seedCache()
        transactions.stubbedToggle = TestDataFactory.createTransaction(id: "coffee", isChecked: true)

        try await makeSUT().point(id: "coffee", origin: .movement, checked: true)

        #expect(transactions.toggledIds == ["coffee"])
        #expect(budgetLines.toggledIds.isEmpty)
        #expect(try cache().toPointCount == 21)
    }

    @Test func tappingACheckedLineAgain_unchecksItAndRaisesTheCount() async throws {
        seedCache(checked: ["rent"])
        budgetLines.stubbedToggle = TestDataFactory.createBudgetLine(id: "rent", isChecked: false)

        try await makeSUT().point(id: "rent", origin: .forecast, checked: false)

        let saved = try cache()
        #expect(saved.toPoint.first { $0.id == "rent" }?.isChecked == false)
        #expect(saved.toPointCount == 23)
    }

    @Test func lineAlreadyPointedElsewhere_staysPointed() async throws {
        seedCache()
        budgetLines.stubbedToggles = [
            TestDataFactory.createBudgetLine(id: "rent", isChecked: false),
            TestDataFactory.createBudgetLine(id: "rent", isChecked: true)
        ]

        try await makeSUT().point(id: "rent", origin: .forecast, checked: true)

        #expect(budgetLines.toggledIds == ["rent", "rent"])
        #expect(try cache().toPoint.first { $0.id == "rent" }?.isChecked == true)
        #expect(try cache().toPointCount == 21)
    }

    @Test func serverError_leavesTheCacheAndThrows() async throws {
        seedCache()
        budgetLines.toggleError = URLError(.badServerResponse)

        await #expect(throws: URLError.self) {
            try await makeSUT().point(id: "rent", origin: .forecast, checked: true)
        }

        #expect(try cache().toPointCount == 22)
        #expect(try cache().toPoint.allSatisfy { !$0.isChecked })
        #expect(reloaded.value.isEmpty)
    }

    @Test func unknownId_doesNothing() async throws {
        seedCache()

        try await makeSUT().point(id: "gone", origin: .forecast, checked: true)

        #expect(budgetLines.toggledIds.isEmpty)
        #expect(try cache().toPointCount == 22)
    }

    @Test func withoutSessionOrClientKey_makesNoCall() async throws {
        seedCache()

        try await makeSUT(hasAccess: false).point(id: "rent", origin: .forecast, checked: true)

        #expect(budgetLines.toggledIds.isEmpty)
        #expect(try cache().toPointCount == 22)
        #expect(reloaded.value.isEmpty)
    }
}

final class LockedBox<Value: Sendable>: @unchecked Sendable {
    private let lock = NSLock()
    private var stored: Value

    init(_ value: Value) { stored = value }

    var value: Value { lock.withLock { stored } }
    func set(_ value: Value) { lock.withLock { stored = value } }
}

extension LockedBox where Value == [String] {
    func append(_ element: String) { lock.withLock { stored.append(element) } }
}
