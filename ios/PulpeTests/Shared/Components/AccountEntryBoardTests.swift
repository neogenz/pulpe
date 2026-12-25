import CoreGraphics
@testable import Pulpe
import Testing

/// The sizes and words the V2 « Compte et système » and « Entrée » boards fix for the PIN,
/// recovery-key, password and status screens.
@MainActor
struct AccountEntryBoardTests {
    @Test("The PIN keypad uses 78 pt keys, 26 pt between columns and 18 pt between dots")
    func numpadGeometry() {
        #expect(DesignTokens.Numpad.buttonSize == 78)
        #expect(DesignTokens.Numpad.columnGap == 26)
        #expect(DesignTokens.Numpad.dotGap == 18)
    }

    @Test("A settings glyph is 16 pt and the pay-day sheet opens at 85 % of the screen")
    func settingsSizes() {
        #expect(DesignTokens.Control.settingsGlyph == 16)
        #expect(DesignTokens.Control.payDaySheetFraction == 0.85)
    }

    @Test("The recovery key reads four groups per line, the last group alone")
    func recoveryKeyLines() {
        let key = String(repeating: "ABCD", count: 13)
        let lines = RecoveryKeySheet.displayLines(of: key).split(separator: "\n")
        #expect(lines.count == 4)
        let fullLines = lines.prefix(3).allSatisfy { $0.split(separator: " ").count == 4 }
        #expect(fullLines)
        #expect(lines.last == "ABCD")
    }

    @Test("A mismatched confirmation says both passwords differ")
    func passwordMismatchWording() {
        #expect(PasswordMatchRow(matches: false).text == "Les deux mots de passe ne correspondent pas.")
    }

    @Test("Choosing a PIN says the amounts are encrypted with it")
    func pinSetupSubtitle() {
        #expect(PinSetupMode.chooseAndSetupRecovery.subtitle.hasPrefix(
            "4 chiffres. Tes montants sont chiffrés avec ce code"
        ))
    }

    @Test("A full status page sets its text 12 pt in, 12 pt under the title, with 4 pt leading")
    func statusPageText() {
        #expect(StatusScreen.Scale.page.textInset == 12)
        #expect(StatusScreen.Scale.page.textGap == 12)
        #expect(StatusScreen.Scale.page.messageLineSpacing == 4)
        #expect(StatusScreen.Scale.sheet.textInset == 0)
    }
}
