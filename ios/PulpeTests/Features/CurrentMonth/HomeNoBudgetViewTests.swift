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

    /// The page would open on a card without a preview, then grow.
    @Test func asItOpens_theTemplatesAreBeingRead() {
        #expect(CreateBudgetViewModel(month: 12, year: 2026).isLoadingTemplates)
    }

    /// The last row of the link that ends the page.
    private static func bottom(_ templates: ListPagesLoadingTests.Templates) async throws -> Int {
        let screen = ListPagesLoadingTests.Screen.iPhone
        let page = HomeNoBudgetView(
            month: 12, year: 2026, isCreationAvailable: true, onCreated: { _ in }, onPickOtherTemplate: {},
            templateService: templates
        )
        let window = try HostedScreen(
            showing: page
                .pulpeBackground()
                .environment(UserSettingsStore())
                .environment(UIPreferencesState())
                .environment(\._accessibilityReduceMotion, true),
            size: screen.size, insets: screen.insets
        )
        defer { window.close() }
        let shot = try await window.settledPixels(paperRow: Int(screen.size.height) - 60)
        return try #require(shot.bands(columns: 150..<240, from: Int(screen.insets.top)).last).upperBound
    }
}
