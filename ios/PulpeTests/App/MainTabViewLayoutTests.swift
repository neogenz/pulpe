import Foundation
@testable import Pulpe
import Testing

@Suite("MainTabView navigation ownership")
struct MainTabViewNavigationOwnershipTests {
    @Test("Global navigation uses the native tab bar, Patrimoine behind its flag")
    func globalNavigationUsesNativeTabBar() throws {
        let source = try SourceFile.read("Pulpe/App/MainTabView.swift")

        #expect(Tab.allCases.count == 5)
        #expect(source.components(separatedBy: "SwiftUI.Tab(").count == 6)
        #expect(source.contains("if featureFlags.isNetWorthEnabled {"))
        // On the tabs alone, login and onboarding drew the system's blue cursor.
        let app = try SourceFile.read("Pulpe/App/PulpeApp.swift")
        #expect(app.components(separatedBy: ".tint(Color.pulpePrimary)").count == 3)
        #expect(!source.contains("toolbarVisibility(.hidden, for: .tabBar)"))
        #expect(!source.contains("floatingTabBar"))
        #expect(!source.contains("tabBarClearance"))
        // V2: one global add button on the root screens, solid green, hosted by the shell.
        #expect(source.contains(".floatingAddFlow("))
        #expect(source.contains("isVisible: showsFloatingAddButton"))
        let addFlow = try SourceFile.read("Pulpe/App/FloatingAddFlow.swift")
        #expect(addFlow.contains("FloatingAddButton {"))
    }

    @Test("Current Month owns transaction creation")
    func currentMonthOwnsTransactionCreation() throws {
        let source = try ["CurrentMonthView.swift", "CurrentMonthView+SavingsWithdrawal.swift"]
            .map { try SourceFile.read("Pulpe/Features/CurrentMonth/\($0)") }
            .joined()

        #expect(source.contains("case addTransaction"))
        #expect(source.contains("MovementSheet("))
        #expect(source.contains("onAdd: store.addTransaction"))
    }
}
