@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// A sheet's keyboard on the open iPhone Duo: what shows behind the sheet holds still.
@Suite(.serialized)
@MainActor
struct ForeignKeyboardTests {
    @Test func homePanes_keepTheirHeight() async throws {
        var pane: HomeHeroPane?
        var bottom: CGFloat?
        let probe = Probe()
        let view = HomePanes { shown in
            Color.clear
                .onChange(of: shown, initial: true) { pane = shown }
                .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).maxY } action: { bottom = $0 }
        } details: {
            Color.clear
        }
        .ignoresForeignKeyboardInset()
        let screen = try await Self.screen(showing: view.background { probe.view })
        defer { screen.close() }
        let before = pane
        #expect(before?.height == 669, "\(String(describing: before))")
        #expect(before?.insets.bottom == 21)
        #expect(bottom == 669)

        try await Self.openKeyboard(on: screen)
        #expect(probe.bottomInset > 100, "the keyboard never reached the page, inset \(probe.bottomInset)")
        #expect(pane == before)
        #expect(bottom == 669)
    }

    @Test func theAddButton_staysAtTheBottom() async throws {
        let probe = Probe()
        let view = Color.white
            .floatingAddFlow(isVisible: true, tabBarHeight: 0)
            .background { probe.view }
            .environment(CurrentMonthStore())
            .environment(UserSettingsStore())
            .environment(AppState())
        let screen = try await Self.screen(showing: view)
        defer { screen.close() }
        let before = try #require(try Self.buttonBottom(on: screen))

        try await Self.openKeyboard(on: screen)
        #expect(probe.bottomInset > 100, "the keyboard never reached the page, inset \(probe.bottomInset)")
        #expect(try Self.buttonBottom(on: screen) == before)
    }

    /// The tab bar's height is read from two of these: the keyboard's would hide it, and drop the button.
    @Test func theTabBarHeight_ignoresTheKeyboard() async throws {
        let probe = Probe()
        var insets: [CGFloat] = []
        let view = Color.clear.onContainerBottomInset { insets.append($0) }.background { probe.view }
        let screen = try await Self.screen(showing: view)
        defer { screen.close() }

        try await Self.openKeyboard(on: screen)
        #expect(probe.bottomInset > 100, "the keyboard never reached the page, inset \(probe.bottomInset)")
        #expect(insets == [21])
    }

    /// Reads the inset a page that refuses nothing is given.
    @MainActor
    private final class Probe {
        var bottomInset: CGFloat = 0
        var view: some View {
            Color.clear
                .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.bottom } action: { self.bottomInset = $0 }
        }
    }

    private static func screen(showing view: some View) async throws -> HostedScreen {
        let screen = try HostedScreen(
            showing: view, size: CGSize(width: 951, height: 669),
            insets: UIEdgeInsets(top: 82, left: 0, bottom: 21, right: 84), sizeClass: .regular
        )
        try await Task.sleep(for: .milliseconds(300))
        return screen
    }

    private static func openKeyboard(on screen: HostedScreen) async throws {
        screen.openForeignKeyboard(height: 420)
        try await Task.sleep(for: .milliseconds(800))
    }

    /// Where the green button ends, in the bottom right corner.
    private static func buttonBottom(on screen: HostedScreen) throws -> Int? {
        let pixels = try screen.pixels()
        return (0..<pixels.height).last { !pixels.isPaper(x: 951 - 84 - 44, y: $0) }
    }
}
