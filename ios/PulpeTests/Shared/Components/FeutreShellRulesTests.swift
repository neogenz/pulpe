import Foundation
import Testing

/// Rules that live in a modifier's place or order, which no value can show.
struct FeutreShellRulesTests {
    @Test("A form with a pinned button keeps the field being typed into whole above it", arguments: [
        "Features/Onboarding/Steps/AddCustomExpenseSheet.swift",
        "Shared/Components/FeedbackSheet.swift",
        "Features/Account/ChangePasswordSheet.swift",
        "Features/Account/SuggestionSheet.swift",
        "Features/Account/VerifyRecoveryKeySheet.swift",
        "Features/Auth/ResetPasswordFlowView.swift",
        "Features/Auth/LoginView.swift",
        "Features/Templates/TemplateDetails/EditTemplateLineSheet.swift",
        "Shared/Components/EditBudgetLineSheet.swift",
    ])
    func formsKeepTheFocusedFieldVisible(path: String) throws {
        let source = try SourceFile.read("Pulpe/\(path)")
        let shell = try SourceFile.read("Pulpe/Shared/Components/SheetFormContainer.swift")
        #expect(shell.contains(".keepsFocusedFieldVisible("))
        #expect(source.contains(".keepsFocusedFieldVisible(") || source.contains("SheetFormContainer("))
        // The rule scrolls to a tag: without one it does nothing.
        #expect(source.firstMatch(of: /\.id\((Form|AmountDescription)?Field\./) != nil)
    }

    @Test("Only a form whose button scrolls with it shows the keyboard toolbar, which can cover a pinned one")
    func pinnedButtonsReplaceTheKeyboardToolbar() throws {
        var withToolbar: Set<String> = []
        var pinnedForms = 0
        for file in SourceFile.swiftFiles(under: "Pulpe") {
            let source = try String(contentsOf: file, encoding: .utf8)
            if source.contains(".keyboardFieldNavigation(") { withToolbar.insert(file.lastPathComponent) }
            guard source.contains("SheetFormContainer("), source.contains(".pulpeStickyBottomCTA {") else { continue }
            pinnedForms += 1
            let hidesToolbar = source.contains("hasPinnedButton: true") || source.contains("focusOrder: []")
            #expect(hidesToolbar, "\(file.lastPathComponent)")
        }
        #expect(withToolbar == ["SheetFormContainer.swift", "PreferencesView.swift"])
        #expect(pinnedForms > 0)
    }

    @Test("Every lifted white surface has its light hairline in dark mode, where the shadow shows nothing", arguments: [
        "Shared/Extensions/View+Extensions.swift": ".pulpeCardBorder(cornerRadius: cornerRadius)",
        "Features/SavingsGoals/SavingsGoalsListView+Rows.swift": ".pulpeCardBorder(",
        "Features/Auth/Pin/Components/NumpadView.swift": "Color.rowCardBorder",
    ])
    func liftedSurfacesHaveADarkHairline(path: String, hairline: String) throws {
        #expect(try SourceFile.read("Pulpe/\(path)").contains(hairline))
    }

    @Test("The green of the entry screens follows the phone: it sits outside the forced dark mode", arguments: [
        "Features/Onboarding/Steps/WelcomeStep.swift",
        "Features/Auth/LoginView.swift",
    ])
    func entryGreenFollowsThePhone(path: String) throws {
        let source = try SourceFile.read("Pulpe/\(path)")
        let forcedDark = try #require(source.range(of: ".environment(\\.colorScheme, .dark)"))
        let green = try #require(source.range(of: ".background { EntryZoneBackground() }"))
        #expect(forcedDark.upperBound <= green.lowerBound)
    }
}
