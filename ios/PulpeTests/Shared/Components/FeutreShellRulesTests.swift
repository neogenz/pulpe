import Foundation
import Testing

/// Rules that live in a modifier's place or order, which no value can show.
struct FeutreShellRulesTests {
    static func source(_ path: String) throws -> String {
        var ios = URL(fileURLWithPath: #filePath)
        for _ in 0..<4 { ios.deleteLastPathComponent() }
        return try String(contentsOf: ios.appendingPathComponent("Pulpe/\(path)"), encoding: .utf8)
    }

    @Test("A form with a pinned button keeps the field being typed into whole above it", arguments: [
        "Features/Onboarding/Steps/AddCustomExpenseSheet.swift",
        "Shared/Components/FeedbackSheet.swift",
        "Features/Account/ChangePasswordSheet.swift",
        "Features/Account/SuggestionSheet.swift",
        "Features/Account/VerifyRecoveryKeySheet.swift",
        "Features/Auth/ResetPasswordFlowView.swift",
        "Features/Auth/LoginView.swift",
    ])
    func formsKeepTheFocusedFieldVisible(path: String) throws {
        let source = try Self.source(path)
        let shell = try Self.source("Shared/Components/SheetFormContainer.swift")
        #expect(shell.contains(".keepsFocusedFieldVisible("))
        #expect(source.contains(".keepsFocusedFieldVisible(") || source.contains("SheetFormContainer("))
        // The rule scrolls to a tag: without one it does nothing.
        #expect(source.firstMatch(of: /\.id\((Form|AmountDescription)?Field\./) != nil)
    }

    @Test("Every lifted white surface has its light hairline in dark mode, where the shadow shows nothing", arguments: [
        "Shared/Extensions/View+Extensions.swift": ".pulpeCardBorder(cornerRadius: cornerRadius)",
        "Features/SavingsGoals/SavingsGoalsListView+Rows.swift": ".pulpeCardBorder(",
        "Features/Auth/Pin/Components/NumpadView.swift": "Color.rowCardBorder",
    ])
    func liftedSurfacesHaveADarkHairline(path: String, hairline: String) throws {
        #expect(try Self.source(path).contains(hairline))
    }

    @Test("The green of the entry screens follows the phone: it sits outside the forced dark mode", arguments: [
        "Features/Onboarding/Steps/WelcomeStep.swift",
        "Features/Auth/LoginView.swift",
    ])
    func entryGreenFollowsThePhone(path: String) throws {
        let source = try Self.source(path)
        let forcedDark = try #require(source.range(of: ".environment(\\.colorScheme, .dark)"))
        let green = try #require(source.range(of: ".background { EntryZoneBackground() }"))
        #expect(forcedDark.upperBound <= green.lowerBound)
    }
}
