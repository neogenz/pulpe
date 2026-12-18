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

    // MARK: - Typography Token Existence

    /// Prevents accidental deletion of feature-specific typography tokens.
    @Test func featureTokens_exist() {
        _ = PulpeTypography.brandTitle
        _ = PulpeTypography.amountHero
        _ = PulpeTypography.amountLarge
        _ = PulpeTypography.amountMedium
        _ = PulpeTypography.progressValue
        _ = PulpeTypography.progressUnit
        _ = PulpeTypography.onboardingTitle
        _ = PulpeTypography.onboardingSubtitle
        _ = PulpeTypography.stepTitle
        _ = PulpeTypography.stepSubtitle
        _ = PulpeTypography.sectionTitle
        _ = PulpeTypography.tutorialBody
        _ = PulpeTypography.tutorialStep
        _ = PulpeTypography.bodyLarge
        _ = PulpeTypography.labelLarge
        _ = PulpeTypography.labelLargeBold
        _ = PulpeTypography.labelMedium
        _ = PulpeTypography.amountHeroLight
        _ = PulpeTypography.amountDisplayLarge
        _ = PulpeTypography.previewAmount
        _ = PulpeTypography.amountXL
        _ = PulpeTypography.cardTitle
        _ = PulpeTypography.sectionIcon
        _ = PulpeTypography.actionIcon
        _ = PulpeTypography.listRowTitle
        _ = PulpeTypography.listRowSubtitle
        _ = PulpeTypography.detailLabel
        _ = PulpeTypography.metricLabel
        _ = PulpeTypography.metricLabelBold
        _ = PulpeTypography.metricMini
        _ = PulpeTypography.inputLabel
        _ = PulpeTypography.inputValue
        _ = PulpeTypography.inputHelper
        _ = PulpeTypography.buttonPrimary
        _ = PulpeTypography.buttonSecondary
        _ = PulpeTypography.numpadKey
        _ = PulpeTypography.numpadSubtext
        _ = PulpeTypography.welcomeEmoji
        _ = PulpeTypography.displayYear
        _ = PulpeTypography.amountCard
        _ = PulpeTypography.handNote
        _ = PulpeTypography.verdictSentence
    }

    /// Prevents accidental deletion of semantic alias tokens.
    @Test func semanticAliases_exist() {
        _ = PulpeTypography.title
        _ = PulpeTypography.title2
        _ = PulpeTypography.title3
        _ = PulpeTypography.headline
        _ = PulpeTypography.subheadline
        _ = PulpeTypography.body
        _ = PulpeTypography.callout
        _ = PulpeTypography.footnote
        _ = PulpeTypography.caption
        _ = PulpeTypography.caption2
    }
}
