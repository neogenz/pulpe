@testable import Pulpe
import SwiftUI
import Testing

/// The accueil of a month without a budget, on the template it would start from.
@Suite(.serialized)
@MainActor
struct HomeNoBudgetViewTests {
    @Test func withoutATemplate_neitherAPreviewNorAButtonIsLeft() async throws {
        let reading = try await Self.bottom(.loading)
        let without = try await Self.bottom(.empty)
        let with = try await Self.bottom(.loaded)
        // More than the preview's placeholder alone (87) or the button alone (62).
        #expect(reading - without > 120, "\(reading) then \(without)")
        #expect(with > reading, "\(reading) then \(with)")
    }

    /// The page would open on a card without a preview, then grow.
    @Test func asItOpens_theTemplatesAreBeingRead() {
        #expect(CreateBudgetViewModel(month: 12, year: 2026).isLoadingTemplates)
    }

    /// The last row of the link that ends the page.
    private static func bottom(_ content: ListPagesLoadingTests.Content) async throws -> Int {
        let screen = ListPagesLoadingTests.Screen.iPhone
        let page = HomeNoBudgetView(
            month: 12, year: 2026, isCreationAvailable: true, onCreated: { _ in }, onPickOtherTemplate: {},
            templateService: ListPagesLoadingTests.Templates(content: content)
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
