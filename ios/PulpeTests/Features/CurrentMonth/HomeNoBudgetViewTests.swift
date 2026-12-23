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

    /// A template created from « Partir d'un autre modèle », without the month: the accueil still said there was none.
    @Test func aSheetClosed_readsTheTemplatesAgain() async throws {
        let templates = FlakyTemplates()
        let sheets = Sheets()
        let window = try Self.window(showing: SheetHost(sheets: sheets, templates: templates))
        defer { window.close() }
        await waitForCondition(timeout: .seconds(5), "the page reads them as it opens") { templates.reads == 1 }
        sheets.closed += 1
        await waitForCondition(timeout: .seconds(5), "a closed sheet reads them again") { templates.reads == 2 }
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
    final class Sheets { var closed = 0 }

    private struct SheetHost: View {
        let sheets: Sheets
        let templates: any TemplateServicing

        var body: some View {
            HomeNoBudgetView(
                month: 12, year: 2026, templatesRevision: sheets.closed, onCreated: { _ in },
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
        let window = try window(showing: SheetHost(sheets: Sheets(), templates: templates))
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
