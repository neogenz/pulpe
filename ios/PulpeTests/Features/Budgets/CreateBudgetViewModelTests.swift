import Foundation
@testable import Pulpe
import Testing

/// The templates a month can start from, as « Nouveau mois » and the accueil read them.
@MainActor
struct CreateBudgetViewModelTests {
    @Test func aReadTemplate_givesItsLinesAndWhatItLeavesToSpend() async {
        let model = await Self.model(reading: FlakyTemplates())
        #expect(model.templateLines["model"]?.map(\.amount) == [900, 500])
        #expect(model.selectedBalance == 400)
    }

    @Test func linesThatCannotBeRead_leaveTheTemplateWithoutFigures() async {
        let model = await Self.model(reading: FlakyTemplates(readsLines: false))
        #expect(model.selectedTemplateId == "model")
        #expect(model.templateLines["model"] == nil)
        #expect(model.selectedBalance == nil)
    }

    @Test func aFailedRead_isNotAnAccountWithoutATemplate() async {
        let model = await Self.model(reading: FlakyTemplates(failures: 1))
        #expect(!model.hasNoTemplate)
        #expect(model.templatesError != nil)

        await model.loadTemplates()
        #expect(model.templatesError == nil)
        #expect(model.error == nil)
        #expect(model.canCreate)
    }

    @Test func anEmptyRead_isAnAccountWithoutATemplate() async {
        let model = await Self.model(reading: ListPagesLoadingTests.Templates(content: .empty))
        #expect(model.hasNoTemplate)
        #expect(model.templatesError == nil)
    }

    /// Closing the sheet over the page reads again: the read it replaces must not end the new one's loading.
    @Test func aReplacedRead_leavesTheLoadingToTheNextOne() async {
        let model = CreateBudgetViewModel(
            month: 12, year: 2026, templateService: ListPagesLoadingTests.Templates(content: .loading)
        )
        let read = Task { await model.loadTemplates() }
        await Task.yield()
        read.cancel()
        await read.value
        #expect(model.isLoadingTemplates)
        #expect(model.error == nil)
    }

    private static func model(reading templates: any TemplateServicing) async -> CreateBudgetViewModel {
        let model = CreateBudgetViewModel(month: 12, year: 2026, templateService: templates)
        await model.loadTemplates()
        return model
    }
}

/// One template, after as many failed reads as asked for.
@MainActor
final class FlakyTemplates: TemplateServicing {
    private var failures: Int
    private let readsLines: Bool
    private(set) var reads = 0

    init(failures: Int = 0, readsLines: Bool = true) {
        self.failures = failures
        self.readsLines = readsLines
    }

    func getAllTemplates() async throws -> [BudgetTemplate] {
        reads += 1
        if failures > 0 {
            failures -= 1
            throw APIError.networkError(URLError(.notConnectedToInternet))
        }
        return try await ListPagesLoadingTests.Templates(content: .loaded).getAllTemplates()
    }

    func getTemplateLines(templateId: String) async throws -> [TemplateLine] {
        guard readsLines else { throw URLError(.timedOut) }
        return ListPagesLoadingTests.Templates.lines(of: templateId)
    }

    func getTemplate(id _: String) async throws -> BudgetTemplate { throw URLError(.unsupportedURL) }
    func checkTemplateUsage(id _: String) async throws -> TemplateUsageData { throw URLError(.unsupportedURL) }
    func deleteTemplate(id _: String) async throws { throw URLError(.unsupportedURL) }
}
