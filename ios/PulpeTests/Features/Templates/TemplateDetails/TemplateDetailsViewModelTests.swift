import Foundation
@testable import Pulpe
import Testing

/// The template page had the same blank-page bug as the budget page and no
/// smoke covers it: the ViewModel is driven here through `TemplateServicing`,
/// without the network or `TemplateService.shared`.
@Suite("Template details cold load", .serialized)
@MainActor
struct TemplateDetailsViewModelTests {
    struct StubTemplateService: TemplateServicing {
        var failure: Error?
        var usedBudgetCount = 0

        let template = BudgetTemplate(
            id: "tpl-1",
            name: "Mois type",
            description: nil,
            userId: nil,
            isDefault: true,
            createdAt: TestDataFactory.fixedDate,
            updatedAt: TestDataFactory.fixedDate
        )

        let lines = [
            Self.line(id: "l1", kind: .income, amount: 5000),
            Self.line(id: "l2", kind: .expense, amount: 1200)
        ]

        func getAllTemplates() async throws -> [BudgetTemplate] { [] }

        func getTemplate(id: String) async throws -> BudgetTemplate {
            if let failure { throw failure }
            return template
        }

        func getTemplateLines(templateId: String) async throws -> [TemplateLine] {
            if let failure { throw failure }
            return lines
        }

        func checkTemplateUsage(id: String) async throws -> TemplateUsageData {
            if let failure { throw failure }
            return TemplateUsageData(isUsed: usedBudgetCount > 0, budgetCount: usedBudgetCount, budgets: [])
        }

        func deleteTemplate(id: String) async throws {
            if let failure { throw failure }
        }

        private static func line(id: String, kind: TransactionKind, amount: Decimal) -> TemplateLine {
            TemplateLine(
                id: id,
                templateId: "tpl-1",
                name: id,
                amount: amount,
                kind: kind,
                recurrence: .fixed,
                description: "",
                createdAt: TestDataFactory.fixedDate,
                updatedAt: TestDataFactory.fixedDate
            )
        }
    }

    @Test func coldPage_startsLoading() {
        let viewModel = TemplateDetailsViewModel(templateId: "tpl-1", templateService: StubTemplateService())

        #expect(viewModel.content == .loading)
    }

    @Test func loadDetails_landsOnLoaded() async {
        let stub = StubTemplateService()
        let viewModel = TemplateDetailsViewModel(templateId: "tpl-1", templateService: stub)

        await viewModel.loadDetails()

        #expect(viewModel.content == .loaded(stub.template))
        #expect(viewModel.lines == stub.lines)
    }

    @Test func loadDetails_failingService_landsOnFailed() async {
        let stub = StubTemplateService(failure: APIError.invalidResponse)
        let viewModel = TemplateDetailsViewModel(templateId: "tpl-1", templateService: stub)

        await viewModel.loadDetails()

        #expect(viewModel.content == .failed(APIError.invalidResponse))
    }

    @Test func loadDetails_unusedTemplate_canBeDeleted() async {
        let viewModel = TemplateDetailsViewModel(templateId: "tpl-1", templateService: StubTemplateService())

        await viewModel.loadDetails()

        #expect(viewModel.usedBudgetCount == 0)
        #expect(viewModel.canDelete)
    }

    @Test func loadDetails_usedTemplate_cannotBeDeleted() async {
        let viewModel = TemplateDetailsViewModel(
            templateId: "tpl-1",
            templateService: StubTemplateService(usedBudgetCount: 9)
        )

        await viewModel.loadDetails()

        #expect(viewModel.usedBudgetCount == 9)
        #expect(!viewModel.canDelete)
    }

    @Test func coldPage_cannotBeDeletedBeforeUsageIsKnown() {
        let viewModel = TemplateDetailsViewModel(templateId: "tpl-1", templateService: StubTemplateService())

        #expect(!viewModel.canDelete)
    }

    /// One line per side of the budget; `failure` cuts the server after the first load.
    @MainActor
    private final class TwoSidedTemplateService: TemplateServicing {
        var failure: Error?
        private(set) var deletedIds: [String] = []
        let budgetLine: TemplateLine
        let separatedLine: TemplateLine

        init(budgetLine: TemplateLine, separatedLine: TemplateLine) {
            self.budgetLine = budgetLine
            self.separatedLine = separatedLine
        }

        func getAllTemplates() async throws -> [BudgetTemplate] { [] }

        func getTemplate(id: String) async throws -> BudgetTemplate {
            if let failure { throw failure }
            return StubTemplateService().template
        }

        func getTemplateLines(templateId: String) async throws -> [TemplateLine] { [budgetLine] }

        func getTemplateLinesBySide(templateId: String) async throws -> TemplateLinesResponse {
            TemplateLinesResponse(data: [budgetLine], separatedAccounts: [
                SeparatedTemplateLines(accountId: "chantier", accountName: "Chantier", lines: [separatedLine])
            ])
        }

        func checkTemplateUsage(id: String) async throws -> TemplateUsageData {
            TemplateUsageData(isUsed: false, budgetCount: 0, budgets: [])
        }

        func deleteTemplate(id: String) async throws { deletedIds.append(id) }
    }

    private func line(_ id: String, _ kind: TransactionKind, _ amount: Decimal) -> TemplateLine {
        TemplateLine(
            id: id, templateId: "tpl-1", name: id, amount: amount, kind: kind, recurrence: .fixed,
            description: "", createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
        )
    }

    @Test func updatedLine_showsBeforeTheServerAnswers_onEitherSideOfTheBudget() async {
        let service = TwoSidedTemplateService(
            budgetLine: line("food", .expense, 600), separatedLine: line("tiles", .expense, 3000)
        )
        let viewModel = TemplateDetailsViewModel(templateId: "tpl-1", templateService: service)
        await viewModel.loadIfNeeded()
        #expect(viewModel.allLines.map(\.amount) == [600, 3000])
        service.failure = APIError.invalidResponse

        await viewModel.updateTemplateLine(line("food", .expense, 700))
        await viewModel.updateTemplateLine(line("tiles", .expense, 3500))

        #expect(viewModel.allLines.map(\.amount) == [700, 3500])
        #expect(viewModel.totals.totalExpenses == 700, "a separated line stays out of the totals")
        #expect(viewModel.error != nil)
    }

    @Test func linesSplitByKind_andDeleteTargetsTheTemplate() async throws {
        let stubbed = TemplateDetailsViewModel(templateId: "tpl-1", templateService: StubTemplateService())
        await stubbed.loadDetails()
        #expect(stubbed.incomeLines.map(\.id) == ["l1"])
        #expect(stubbed.expenseLines.map(\.id) == ["l2"])
        #expect(stubbed.savingLines.isEmpty)

        let service = TwoSidedTemplateService(
            budgetLine: line("food", .expense, 600), separatedLine: line("tiles", .expense, 3000)
        )
        try await TemplateDetailsViewModel(templateId: "tpl-1", templateService: service).deleteTemplate()
        #expect(service.deletedIds == ["tpl-1"])
    }
}
