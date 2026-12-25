@testable import Pulpe
import SwiftUI
import Testing

/// « Hinzufügen » held at its full width pushed the card past both edges of the folded Duo.
@Suite(.serialized)
@MainActor
struct AccountProfileCardTests {
    @Test(arguments: [DynamicTypeSize.accessibility4, .accessibility5])
    func inGerman_theCardStaysOnTheFoldedDuo(textSize: DynamicTypeSize) async throws {
        let screen = ListPagesLoadingTests.Screen.foldedDuo
        let state = AppState()
        state.currentUser = UserInfo(id: "user", email: "anna.muster@example.com")
        let window = try HostedScreen(
            showing: NavigationStack { AccountView() }
                .environment(state)
                .environment(TagStore())
                .environment(FeatureFlagsStore())
                .environment(UserSettingsStore())
                .environment(\.locale, Locale(identifier: "de"))
                .environment(\._accessibilityReduceMotion, true)
                .dynamicTypeSize(textSize),
            size: screen.size, insets: screen.insets
        )
        defer { window.close() }
        let shot = try await window.settledPixels(paperRow: Int(screen.insets.top) + 54)
        // Inside the margin the page leaves on its side: the card's shadow reaches there, never its white.
        let card = try #require(shot.firstBlock(below: Int(screen.insets.top) + 54, x: 60, rows: 100))
        let keepsTheMargin = (card..<card + 100).allSatisfy { shot.color(x: 10, y: $0) != [255, 255, 255] }
        #expect(keepsTheMargin)
    }
}
