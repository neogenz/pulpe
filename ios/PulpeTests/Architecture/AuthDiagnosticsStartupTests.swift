import Foundation
import Testing

@Suite("Auth diagnostics startup invariants")
struct AuthDiagnosticsStartupTests {
    @Test("Analytics initializes once before AppState")
    func analyticsInitialization_beforeAppState_occursExactlyOnce() throws {
        let source = try SourceFile.read("Pulpe/App/PulpeApp.swift")
        let analyticsCall = "AnalyticsService.shared.initialize()"
        let analyticsRange = try #require(source.range(of: analyticsCall))
        let appStateRange = try #require(source.range(of: "let appState = AppState()"))

        #expect(analyticsRange.lowerBound < appStateRange.lowerBound)
        #expect(source[analyticsRange.upperBound...].range(of: analyticsCall) == nil)
    }
}
