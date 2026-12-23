import Foundation
@testable import Pulpe
import Testing

/// The month read from the server, through the real service and decoder. The server is a
/// protocol of its own, so another suite's requests never reach it.
@Suite("CurrentMonthStore loading", .serialized)
@MainActor
struct CurrentMonthStoreLoadingTests {
    private let period = BudgetPeriodCalculator.periodForDate(Date(), payDayOfMonth: nil)
    private let line = TestDataFactory.createBudgetLine(id: "food", budgetId: "loading-month", amount: 600)
    private let movement = TestDataFactory.createTransaction(id: "shop", budgetId: "loading-month", amount: 40)

    private struct Details: Encodable {
        let budget: Budget
        let transactions: [Transaction]
        let budgetLines: [BudgetLine]
        let checkingDays: [String: Int]
    }

    private struct Envelope<Payload: Encodable>: Encodable {
        let success = true
        let data: Payload
    }

    nonisolated private static func encode(_ payload: some Encodable) throws -> Data {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return try encoder.encode(Envelope(data: payload))
    }

    /// As the backend lists them: the farthest month first, one year when asked, then the limit.
    private func serve(hasBudget: Bool = true, monthsAhead: Int = 0) throws {
        let budget = TestDataFactory.createBudget(id: "loading-month", month: period.month, year: period.year)
        let ahead = (0..<monthsAhead).map {
            let next = BudgetPeriodCalculator.periodFromIndex(BudgetPeriodCalculator.periodIndex(period) + 1 + $0)
            return TestDataFactory.createBudget(id: "ahead-\($0)", month: next.month, year: next.year)
        }
        let months = ahead.reversed() + (hasBudget ? [budget] : [])
        MonthServer.list = { query in
            let asked = months.filter { query["year"] == nil || query["year"] == String($0.year) }
            let limit = query["limit"].flatMap(Int.init) ?? asked.count
            return try Self.encode(Array(asked.prefix(limit)))
        }
        MonthServer.details = try Self.encode(
            Details(budget: budget, transactions: [movement], budgetLines: [line], checkingDays: ["food": 1])
        )
        MonthServer.isDown = false
    }

    private func makeStore() throws -> CurrentMonthStore {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [MonthServer.self]
        let client = APIClient(
            session: URLSession(configuration: configuration),
            baseURL: try #require(URL(string: "https://month.pulpe.test")),
            authTokenProvider: { "token" },
            clientKeyProvider: { TestDataFactory.testClientKey }
        )
        return CurrentMonthStore(
            budgetService: BudgetService(apiClient: client),
            budgetLineService: MockBudgetLineService(),
            transactionService: MockTransactionService()
        )
    }

    @Test func startup_loadsTheMonthInProgress() async throws {
        try serve()
        let store = try makeStore()

        await store.loadBudgetSummary()

        #expect(store.contentState == .loaded)
        #expect(store.budgetLines.map(\.id) == ["food"])
        #expect(store.transactions.map(\.id) == ["shop"])
    }

    /// The accueil said there was no budget this month, and offered to create the one there was.
    @Test func startup_findsTheMonthBehindAYearPlannedAhead() async throws {
        try serve(monthsAhead: 13)
        let store = try makeStore()
        await store.loadBudgetSummary()
        #expect(store.contentState == .loaded)
        #expect(store.budget?.id == "loading-month")
    }

    @Test func startup_withoutABudgetForThePeriod_isEmpty() async throws {
        try serve(hasBudget: false)
        let store = try makeStore()
        await store.loadBudgetSummary()
        #expect(store.contentState == .empty)

        await store.forceRefresh()
        #expect(store.contentState == .empty)
        #expect(store.error == nil)
    }

    @Test func aFailedLoad_isClearedBeforeTheNextOne() async throws {
        try serve()
        MonthServer.isDown = true
        let store = try makeStore()
        await store.loadBudgetSummary()
        #expect(store.contentState == .failed)
        #expect(store.error != nil)

        store.prepareForReload()
        #expect(store.contentState == .idle)
        #expect(store.error == nil)

        MonthServer.isDown = false
        await store.loadIfNeeded()
        #expect(store.contentState == .loaded)
    }

    @Test func aFailedRefresh_keepsTheMonthOnScreen() async throws {
        try serve()
        let store = try makeStore()
        await store.forceRefresh()
        MonthServer.isDown = true

        await store.forceRefresh()

        #expect(store.contentState == .loaded)
        #expect(store.budgetLines.map(\.id) == ["food"])
        #expect(store.error != nil)
    }

    @Test func anEditedRow_announcesTheMutation_thenTakesTheServersMonth() async throws {
        try serve()
        let store = try makeStore()
        await store.forceRefresh()
        var amountsWhenAnnounced: [Decimal] = []
        store.onMutation = {
            amountsWhenAnnounced.append(store.budgetLines[0].amount + store.transactions[0].amount)
        }

        await store.updateBudgetLine(TestDataFactory.createBudgetLine(id: "food", amount: 700))
        await store.updateTransaction(TestDataFactory.createTransaction(id: "shop", amount: 50))

        #expect(amountsWhenAnnounced == [740, 650], "the edit shows before the server answers")
        #expect(store.budgetLines.map(\.amount) == [600])
        #expect(store.transactions.map(\.amount) == [40])
        #expect(!store.isSettling)
    }

    @Test func aNewPayDay_forgetsTheUsualPointingDays() async throws {
        try serve()
        let store = try makeStore()
        await store.forceRefresh()
        let salary = TestDataFactory.createBudgetLine(id: "salary", budgetId: "loading-month", kind: .income)
        #expect(store.orderedForChecking([salary, line]).map(\.id) == ["food", "salary"], "its usual day has come")

        store.setPayDay(25)

        #expect(store.payDayOfMonth == 25)
        #expect(store.orderedForChecking([line, salary]).map(\.id) == ["salary", "food"])
        #expect(!store.hasTogglesInFlight)
    }
}

/// Answers the budget list, then the month's details; `isDown` cuts the connection.
private final class MonthServer: URLProtocol, @unchecked Sendable {
    nonisolated(unsafe) static var list: @Sendable ([String: String]) throws -> Data = { _ in Data() }
    nonisolated(unsafe) static var details = Data()
    nonisolated(unsafe) static var isDown = false

    override static func canInit(with request: URLRequest) -> Bool { true }
    override static func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard !Self.isDown else {
            client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
            return
        }
        let isDetails = request.url?.path.contains("loading-month") == true
        let items = request.url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
        let query = Dictionary(items.map { ($0.name, $0.value ?? "") }) { first, _ in first }
        let body = isDetails ? Self.details : (try? Self.list(query)) ?? Data()
        client?.urlProtocol(
            self, didReceive: makeHTTPResponse(for: request, statusCode: 200), cacheStoragePolicy: .notAllowed
        )
        client?.urlProtocol(self, didLoad: body)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}
