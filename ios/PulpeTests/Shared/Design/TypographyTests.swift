@testable import Pulpe
import Testing
import UIKit

struct TypographyTests {
    // MARK: - Font Registration

    /// Each Poppins weight is its own file: each name below must resolve, proving the file is
    /// bundled and listed in UIAppFonts. A missing file would silently fall back to the system
    /// font on screen. A role that misspells one of these names is not caught here.
    @Test(arguments: [
        "Poppins-Medium",
        "Poppins-SemiBold",
        "Poppins-Bold",
        "Poppins-ExtraBold",
    ])
    func customFont_isRegisteredAndLoadable(postScriptName: String) {
        let font = UIFont(name: postScriptName, size: 17)
        #expect(font != nil, "Font '\(postScriptName)' not found — verify .ttf is bundled and UIAppFonts is configured")
        #expect(font?.fontName == postScriptName)
    }
}
