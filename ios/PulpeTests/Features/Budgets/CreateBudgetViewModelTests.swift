import Foundation
@testable import Pulpe
import Testing

/// The templates a month can start from, as « Nouveau mois » and the accueil read them.
@MainActor
struct CreateBudgetViewModelTests {
    @Test func aReadTemplate_givesItsLinesAndWhatItLeavesToSpend() async {
        let model = await Self.model(reading: ScriptedTemplates(.one))
        #expect(model.templateLines["model"]?.map(\.amount) == [900, 500])
        #expect(model.selectedBalance == 400)
    }

    @Test func linesThatCannotBeRead_leaveTheTemplateWithoutFigures() async {
        let model = await Self.model(reading: ScriptedTemplates(.one, lines: .failure))
        #expect(model.selectedTemplateId == "model")
        #expect(model.templateLines["model"] == nil)
        #expect(model.selectedBalance == nil)
    }

    @Test func aFailedRead_isNotAnAccountWithoutATemplate() async {
        let model = await Self.model(reading: ScriptedTemplates(.failure, .one))
        #expect(!model.hasNoTemplate)
        #expect(model.templatesError != nil)

        await model.loadTemplates()
        #expect(model.templatesError == nil)
        #expect(model.error == nil)
        #expect(model.canCreate)
    }

    @Test func anEmptyRead_isAnAccountWithoutATemplate() async {
        let model = await Self.model(reading: ScriptedTemplates(.none))
        #expect(model.hasNoTemplate)
        #expect(model.templatesError == nil)
    }

    /// A template was just created from « Pas encore de modèle »: saying it again would have it created twice.
    @Test func aFailedReadAfterAnEmptyOne_isNotAnAccountWithoutATemplate() async {
        let model = await Self.model(reading: ScriptedTemplates(.none, .failure))
        await model.loadTemplates()
        #expect(!model.hasNoTemplate)
        #expect(model.templatesError != nil)
    }

    @Test func aFailedReadAfterAFullOne_keepsTheTemplates() async {
        let model = await Self.model(reading: ScriptedTemplates(.one, .failure))
        await model.loadTemplates()
        #expect(model.canCreate)
        #expect(model.templatesError == nil)
        #expect(model.error != nil)
    }

    @Test func theFirstRead_keepsTheMonthFromBeingCreatedUntilTheLinesAreIn() async {
        let templates = ScriptedTemplates(.one, lines: .silence)
        let model = CreateBudgetViewModel(month: 12, year: 2026, templateService: templates)
        #expect(!model.canCreate)
        let read = Task { await model.loadTemplates() }
        await waitForCondition("the lines are being read") { templates.lineReads == 1 }
        #expect(!model.canCreate)
        read.cancel()
        await read.value
    }

    /// Every closing sheet reads again: the button went grey under a template already on screen.
    @Test func readingAgain_leavesTheMonthReadyToCreate() async {
        let templates = ScriptedTemplates(.one, .silence)
        let model = await Self.model(reading: templates)
        let read = Task { await model.loadTemplates() }
        await waitForCondition("the templates are being read again") { templates.reads == 2 }
        #expect(model.canCreate)
        read.cancel()
        await read.value
    }

    /// Leaving the accueil meanwhile: it came back on a template without figures, then grew.
    @Test func aReadCutDuringTheLines_choosesNothingAndKeepsWaiting() async {
        let templates = ScriptedTemplates(.one, lines: .silence)
        let model = CreateBudgetViewModel(month: 12, year: 2026, templateService: templates)
        let read = Task { await model.loadTemplates() }
        await waitForCondition("the lines are being read") { templates.lineReads == 1 }
        read.cancel()
        await read.value
        #expect(model.selectedTemplateId == nil)
        #expect(model.isLoadingTemplates)
        #expect(model.error == nil)
    }

    /// A sheet closed while the lines came in, then the connection lost: the accueil stayed grey for good.
    @Test func aFailedReadAfterACutOne_offersToRetry() async {
        let templates = ScriptedTemplates(.one, .failure, lines: .silence)
        let model = CreateBudgetViewModel(month: 12, year: 2026, templateService: templates)
        let read = Task { await model.loadTemplates() }
        await waitForCondition("the lines are being read") { templates.lineReads == 1 }
        read.cancel()
        await read.value

        await model.loadTemplates()
        #expect(model.templatesError != nil)
    }

    /// « Nouveau mois » shows the rows before their figures: the tap was lost once those came in.
    @Test func aTemplateChosenDuringTheFirstRead_staysChosen() async {
        let templates = ScriptedTemplates(.newDefault, lines: .pause)
        let model = CreateBudgetViewModel(month: 12, year: 2026, templateService: templates)
        let read = Task { await model.loadTemplates() }
        await waitForCondition("the lines are being read") { templates.lineReads == 2 }
        model.selectedTemplateId = "model"
        await read.value
        #expect(model.selectedTemplateId == "model")
        #expect(!model.isLoadingTemplates)
    }

    /// Created from « Partir d'un autre modèle », it is what the accueil now offers to start from.
    @Test func aNewDefaultTemplate_takesOverWhenTheTemplatesAreReadAgain() async {
        let model = await Self.model(reading: ScriptedTemplates(.one, .newDefault))
        #expect(model.selectedTemplateId == "model")
        await model.loadTemplates()
        #expect(model.selectedTemplateId == "new")
    }

    @Test func theDefaultTemplate_leadsTheChoice() async {
        let model = await Self.model(reading: ScriptedTemplates(.newDefault))
        #expect(model.templates.map(\.id) == ["new", "model"])
    }

    /// The template's own page says 3 lines: « Nouveau mois » and the list say the same.
    @Test func theLineCount_includesSeparatedAccountsButTheBalanceDoesNot() async {
        let templates = ScriptedTemplates(.one, separated: 1)
        let model = await Self.model(reading: templates)
        #expect(model.templateLineCounts["model"] == 3)
        #expect(model.templateLines["model"]?.count == 2)
        #expect(model.selectedBalance == 400)

        let list = TemplateListViewModel(templateService: templates)
        await list.loadTemplates()
        #expect(list.summaries["model"]?.lineCount == 3)
        #expect(list.summaries["model"]?.available == 400)
    }

    /// Closing the sheet over the page reads again: the read it replaces must not end the new one's loading.
    @Test func aReplacedRead_leavesTheLoadingToTheNextOne() async {
        let model = CreateBudgetViewModel(month: 12, year: 2026, templateService: ScriptedTemplates(.silence))
        let read = Task { await model.loadTemplates() }
        await Task.yield()
        read.cancel()
        await read.value
        #expect(model.isLoadingTemplates)
        #expect(model.error == nil)
    }

    /// Paid on the 5th, 3 January 2027 still offers December 2026: picking January must not lose the way back.
    @Test func theYearFirstOffered_staysWithinReach() throws {
        let earlyJanuary = try #require(SavingsGoalDateFormatter.parse("2027-01-03"))
        let model = CreateBudgetViewModel(month: 12, year: 2026, now: earlyJanuary)
        model.period = BudgetPeriod(month: 1, year: 2027)
        #expect(model.yearRange == 2026...(2027 + AppConfiguration.maxBudgetYearsAhead))
    }

    private static func model(reading templates: any TemplateServicing) async -> CreateBudgetViewModel {
        let model = CreateBudgetViewModel(month: 12, year: 2026, templateService: templates)
        await model.loadTemplates()
        return model
    }
}

/// What each read of the templates answers, in order; the last answer holds from then on.
@MainActor
final class ScriptedTemplates: TemplateServicing {
    enum Answer { case one, newDefault, none, failure, silence, pause }

    private let answers: [Answer]
    private let lines: Answer
    private let separated: Int
    private(set) var reads = 0
    private(set) var lineReads = 0

    init(_ answers: Answer..., lines: Answer = .one, separated: Int = 0) {
        self.answers = answers
        self.lines = lines
        self.separated = separated
    }

    func getAllTemplates() async throws -> [BudgetTemplate] {
        let answer = answers[min(reads, answers.count - 1)]
        reads += 1
        try await wait(for: answer)
        let templates = ListPagesLoadingTests.Templates(content: answer == .none ? .empty : .loaded)
        return try await templates.getAllTemplates() + (answer == .newDefault ? [Self.newDefault] : [])
    }

    private static let newDefault = BudgetTemplate(
        id: "new", name: "Nouveau", description: nil, userId: nil, isDefault: true,
        createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
    )

    func getTemplateLines(templateId: String) async throws -> [TemplateLine] {
        lineReads += 1
        try await wait(for: lines)
        return ListPagesLoadingTests.Templates.lines(of: templateId)
    }

    func getTemplateLinesBySide(templateId: String) async throws -> TemplateLinesResponse {
        let lines = try await getTemplateLines(templateId: templateId)
        return TemplateLinesResponse(data: lines, separatedAccounts: separated == 0 ? [] : [
            SeparatedTemplateLines(accountId: "work", accountName: "Chantier", lines: Array(lines.prefix(separated))),
        ])
    }

    private func wait(for answer: Answer) async throws {
        switch answer {
        case .one, .newDefault, .none: break
        case .failure: throw APIError.networkError(URLError(.notConnectedToInternet))
        case .silence: try await Task.sleep(for: .seconds(60))
        case .pause: try await Task.sleep(for: .milliseconds(300))
        }
    }

    func getTemplate(id _: String) async throws -> BudgetTemplate { throw URLError(.unsupportedURL) }
    func checkTemplateUsage(id _: String) async throws -> TemplateUsageData { throw URLError(.unsupportedURL) }
    func deleteTemplate(id _: String) async throws { throw URLError(.unsupportedURL) }
}
