@testable import Pulpe
import SwiftUI
import Testing

/// The accueil of a month without a budget, on the template it would start from.
@Suite(.serialized)
@MainActor
struct HomeNoBudgetViewTests {
    @Test func withoutATemplate_neitherAPreviewNorAButtonIsLeft() async throws {
        let reading = try await Self.bottom(ListPagesLoadingTests.Templates(content: .loading))
        let without = try await Self.bottom(ListPagesLoadingTests.Templates(content: .empty))
        // More than the preview alone (five rows of 52, their rules and a gap) or the button alone (62).
        #expect(reading - without > 300, "\(reading) then \(without)")
    }

    /// The button went down as the template came in, under the finger about to press it.
    @Test func withATemplate_thePageStaysPutAndReadsItsLinesOnce() async throws {
        let templates = ListPagesLoadingTests.Templates(content: .loaded)
        let reading = try await Self.bottom(ListPagesLoadingTests.Templates(content: .loading))
        let read = try await Self.bottom(templates)
        #expect(abs(reading - read) <= 2, "\(reading) then \(read)")
        let lineReads = await templates.lineReads.count
        #expect(lineReads == 1)
    }

    /// « Réessayer » comes after what went wrong and before the month it would unlock.
    @Test func aFailedRead_showsTheErrorAndRetryBetweenTheCardAndTheButton() async throws {
        let window = try Self.window(showing: Host(request: Request(), templates: ScriptedTemplates(.failure)))
        defer { window.close() }
        let screen = ListPagesLoadingTests.Screen.iPhone
        let shot = try await window.settledPixels(paperRow: Int(screen.size.height) - 60)
        let errorEdge = (0..<shot.height).filter { y in
            (14..<24).contains { x in
                let color = shot.color(x: x, y: y)
                return color[0] > 150 && color[1] < 90 && color[2] < 90
            }
        }
        let cardTitle = try #require(shot.firstInk(columns: 100..<300))
        let error = try #require(errorEdge.first)
        let errorEnd = try #require(errorEdge.last)
        let below = errorEnd + 4..<shot.height
        let retry = try #require(below.first { shot.hasInk(columns: 30..<80, rows: $0..<$0 + 1) })
        let button = try #require(shot.firstBlock(below: errorEnd + 10, x: 350, rows: 30))
        #expect(cardTitle.upperBound < error)
        #expect(retry < button)
    }

    /// What a closing sheet asks for: a template may have been created in it, without the month.
    @Test func askedAgain_thePageReadsTheTemplatesAgain() async throws {
        let templates = ScriptedTemplates(.one)
        let request = Request()
        let window = try Self.window(showing: Host(request: request, templates: templates))
        defer { window.close() }
        await waitForCondition(timeout: .seconds(5), "the page reads them as it opens") { templates.reads == 1 }
        request.revision += 1
        await waitForCondition(timeout: .seconds(5), "asked again, it reads them again") { templates.reads == 2 }
    }

    /// The month being lived, not the calendar's: paid on the 5th, 3 December is still November; paid on
    /// the 25th, 26 November is already December.
    @Test(arguments: [(5, "2026-12-03", 11), (25, "2026-11-26", 12)])
    func theMonthToCreate_isTheOneBeingLived(payDay: Int, today: String, month: Int) throws {
        let date = try #require(SavingsGoalDateFormatter.parse(today))
        let shown = CurrentMonthView.noBudgetMonth(on: date, payDayOfMonth: payDay)
        #expect(shown == BudgetPeriod(month: month, year: 2026))
    }

    @Observable @MainActor
    final class Request { var revision = 0 }

    private struct Host: View {
        let request: Request
        let templates: any TemplateServicing

        var body: some View {
            HomeNoBudgetView(
                month: 12, year: 2026, templatesRevision: request.revision, onCreated: { _ in },
                onPickOtherTemplate: {}, templateService: templates
            )
        }
    }

    /// The page would open on a card without a preview, then grow.
    @Test func asItOpens_theTemplatesAreBeingRead() {
        #expect(CreateBudgetViewModel(month: 12, year: 2026).isLoadingTemplates)
    }

    /// The last row of the link that ends the page.
    private static func bottom(_ templates: ListPagesLoadingTests.Templates) async throws -> Int {
        let window = try window(showing: Host(request: Request(), templates: templates))
        defer { window.close() }
        let screen = ListPagesLoadingTests.Screen.iPhone
        let shot = try await window.settledPixels(paperRow: Int(screen.size.height) - 60)
        return try #require(shot.bands(columns: 150..<240, from: Int(screen.insets.top)).last).upperBound
    }

    private static func window(showing page: some View) throws -> HostedScreen {
        let screen = ListPagesLoadingTests.Screen.iPhone
        return try HostedScreen(
            showing: page
                .pulpeBackground()
                .environment(UserSettingsStore())
                .environment(UIPreferencesState())
                .environment(\._accessibilityReduceMotion, true),
            size: screen.size, insets: screen.insets
        )
    }
}
