import SwiftUI

/// Typography system for Pulpe
///
/// - **Poppins**: titles + financial amounts
/// - **System (SF Pro)**: all content, labels, captions, buttons
///
/// Exceptions outside this file are limited to:
/// - Functional monospaced text (recovery keys, codes, tabular values)
/// - SF Symbols sizing on `Image(systemName:)`
/// - Technical accessibility/rendering cases that cannot be expressed with an existing token
///
/// System weights go through `.weight(_:)`: a home-screen widget draws `.system(_:weight:)` at regular weight.
/// A Poppins role names its weight's file by PostScript name instead: SwiftUI never synthesizes a
/// bolder Poppins, and a misspelled name silently falls back to the system font.
/// Poppins has no fixed-width digits, so `.monospacedDigit()` on a Poppins role changes nothing.
enum PulpeTypography {
    // MARK: - V2 roles

    /// Hero figure (Poppins 800, 52pt, tracking `DesignTokens.Tracking.heroV2`).
    static let heroAmount = Font.custom(
        "Poppins-ExtraBold", size: DesignTokens.HeroAmount.sheetUnitsSize, relativeTo: .largeTitle
    ).monospacedDigit()
    /// Cents of the hero figure: 0.56em, as the board writes « 18.60 ».
    static let heroAmountCents = Font.custom("Poppins-ExtraBold", size: 29, relativeTo: .largeTitle)
    /// Currency suffix beside the hero figure: 0.42em, ink2, bold.
    static let heroCurrencySuffix = Font.custom("Poppins-Bold", size: 22, relativeTo: .largeTitle)
    /// Units of the month's figure (Poppins 800, 60pt); its cents and currency below.
    static let monthHeroUnits = Font.custom(
        "Poppins-ExtraBold", size: DesignTokens.HeroAmount.unitsSize, relativeTo: .largeTitle
    )
    static let monthHeroCents = Font.custom(
        "Poppins-ExtraBold", size: DesignTokens.HeroAmount.centsSize, relativeTo: .largeTitle
    )
    static let monthHeroCurrency = Font.custom(
        "Poppins-Bold", size: DesignTokens.HeroAmount.currencySize, relativeTo: .largeTitle
    )
    /// The Home's figure (Poppins 800, 78pt), larger than the month's; cents and currency below.
    static let homeHeroUnits = Font.custom(
        "Poppins-ExtraBold", size: DesignTokens.HeroAmount.homeUnitsSize, relativeTo: .largeTitle
    )
    static let homeHeroCents = Font.custom(
        "Poppins-ExtraBold", size: DesignTokens.HeroAmount.homeCentsSize, relativeTo: .largeTitle
    )
    static let homeHeroCurrency = Font.custom(
        "Poppins-Bold", size: DesignTokens.HeroAmount.homeCurrencySize, relativeTo: .largeTitle
    )
    /// « aujourd'hui » written beside the Home curve's dot (Poppins 500, 14pt).
    static let chartNote = Font.custom("Poppins-Medium", size: 14, relativeTo: .footnote)
    /// The initial in the Home bar's avatar (V2 `.avatar`: 17pt, 700).
    static let avatarInitial: Font = .system(.body).weight(.bold)
    /// Title of the month in the navigation bar (Poppins 600, 17pt).
    static let navTitle = Font.custom("Poppins-SemiBold", size: 17, relativeTo: .headline)
    /// Big figure (Poppins 800, 36pt).
    static let bigAmount = Font.custom("Poppins-ExtraBold", size: 36, relativeTo: .largeTitle).monospacedDigit()
    static let bigAmountCents = Font.custom(
        "Poppins-ExtraBold", size: DesignTokens.HeroAmount.compactCentsSize, relativeTo: .largeTitle
    )
    static let bigCurrencySuffix = Font.custom("Poppins-Bold", size: 15, relativeTo: .largeTitle)
    /// Large title of a root screen (Poppins 800, 34pt).
    static let pageTitle = Font.custom("Poppins-ExtraBold", size: 34, relativeTo: .largeTitle)
    /// Subtitle under a large title (15pt).
    static let pageSubtitle: Font = .subheadline
    /// Title of an empty state or a status screen (Poppins 700, 20pt, V2 `.k1 .empty h3`).
    static let statusTitle = Font.custom("Poppins-Bold", size: 20, relativeTo: .title3)
    /// Row title (16pt semibold).
    static let rowTitle: Font = .system(.callout).weight(.semibold)
    /// Value line of a settings row and a form line (16pt regular).
    static let rowTitleRegular: Font = .system(.callout)
    /// Trailing amount of a row (Poppins 700, 16pt).
    static let rowAmount = Font.custom("Poppins-Bold", size: 16, relativeTo: .callout).monospacedDigit()
    /// The amount of a plain listed line: a recap month, a model line being written (V2 `.row .amt`).
    static let lineAmount = Font.custom("Poppins-SemiBold", size: 16, relativeTo: .callout).monospacedDigit()
    /// A figure inside the line under a tab's title (V2 `.lsub b`).
    static let subtitleFigure = Font.custom("Poppins-SemiBold", size: 17, relativeTo: .body).monospacedDigit()
    /// The amount saved on a goal tile (V2 `.pot .val b`).
    static let tileAmount = Font.custom("Poppins-ExtraBold", size: 30, relativeTo: .title).monospacedDigit()
    /// A month's remainder in the Budgets year grid (V2 `.p-cell b`).
    static func cellAmount(scale: CGFloat = 1) -> Font {
        .custom("Poppins-Bold", size: 13 * scale, relativeTo: .footnote).monospacedDigit()
    }
    /// Figures in the gauge legend (Poppins 700, 14pt).
    static let legendAmount = Font.custom("Poppins-Bold", size: 14, relativeTo: .footnote).monospacedDigit()
    /// Total line of a formula card (Poppins 800, 18pt).
    static let totalAmount = Font.custom("Poppins-ExtraBold", size: 18, relativeTo: .callout).monospacedDigit()
    /// The figure of a grey count tile: a goal's pace, what a deletion takes (V2 `.mid-num`).
    static let statAmount = Font.custom("Poppins-ExtraBold", size: 22, relativeTo: .title2).monospacedDigit()
    /// "After" figure of an impact block (Poppins 700, 17pt).
    static let impactAmount = Font.custom("Poppins-Bold", size: 17, relativeTo: .body).monospacedDigit()
    /// "Before" figure of an impact block, set against the bold "after" (Poppins 500, 17pt: the
    /// lightest Poppins the app ships).
    static let impactAmountRegular = Font.custom("Poppins-Medium", size: 17, relativeTo: .body).monospacedDigit()
    /// Caption, 13pt minimum, in ink2.
    static let captionRegular: Font = .footnote
    /// A caption that states an overrun (13pt semibold, in ochre).
    static let captionSemibold: Font = .system(.footnote).weight(.semibold)
    /// Chip label and small button (15pt semibold).
    static let chipLabel: Font = .system(.subheadline).weight(.semibold)
    /// Banner text (15pt).
    static let bannerText: Font = .subheadline
    /// Note written beside a figure, as if by hand (Poppins 500, 15pt).
    static let handNote = Font.custom("Poppins-Medium", size: 15, relativeTo: .subheadline)
    /// State sentence under the Home figure (Poppins 600, 20pt).
    static let verdictSentence = Font.custom("Poppins-SemiBold", size: 20, relativeTo: .title3)

    // MARK: - Brand Titles (Poppins Bold)

    static let brandTitle = Font.custom("Poppins-Bold", size: 34, relativeTo: .largeTitle)
    static let onboardingTitle = Font.custom("Poppins-Bold", size: 28, relativeTo: .title)
    /// The title of a tab's first-access page (V2 `Objectif-intro`).
    static let introTitle = Font.custom("Poppins-Bold", size: 30, relativeTo: .title)
    static let stepTitle = Font.custom("Poppins-Bold", size: 22, relativeTo: .title2)
    /// Heading that opens a section of content. The brand face at 21pt is what tells a
    /// section from the rows under it — without it the two sit 2pt apart in the same
    /// family and weight, and only a rule between them can say which is which.
    static let sectionTitle = Font.custom("Poppins-Bold", size: 21, relativeTo: .title3)

    // MARK: - Display (Poppins ExtraBold — large decorative/hero)

    /// Year display number in budget list (72pt)
    static let displayYear = Font.custom("Poppins-ExtraBold", size: 72, relativeTo: .largeTitle)
    static let heroIcon = Font.custom("Poppins-ExtraBold", size: 48, relativeTo: .largeTitle)
    /// Welcome/onboarding hero text (64pt)
    static let welcomeEmoji = Font.custom("Poppins-Bold", size: 64, relativeTo: .largeTitle)

    // MARK: - Dashboard Hero (Poppins — split amount)

    /// Dominant figure of the dashboard hero amount (48pt).
    static let dashboardHeroAmount = Font.custom("Poppins-ExtraBold", size: 48, relativeTo: .largeTitle)
    /// Currency suffix beside it — same baseline, deliberately secondary (24pt).
    /// Scales against `.largeTitle` like the figure so the pair keeps its ratio.
    static let dashboardHeroCurrency = Font.custom("Poppins-Bold", size: 24, relativeTo: .largeTitle)

    // MARK: - Financial Amounts (Poppins ExtraBold — hero numbers)

    static let amountHero = Font.custom("Poppins-ExtraBold", size: 34, relativeTo: .largeTitle)
    static let amountDisplayLarge = Font.custom("Poppins-ExtraBold", size: 32, relativeTo: .largeTitle)
    static let previewAmount = Font.custom("Poppins-Bold", size: 28, relativeTo: .title)
    static let amountXL = Font.custom("Poppins-ExtraBold", size: 24, relativeTo: .title2)
    static let amountCard = Font.custom("Poppins-ExtraBold", size: 20, relativeTo: .title3)

    // MARK: - Display / Amount (SF Pro — auxiliary)

    static let amountHeroLight: Font = .system(size: 44, weight: .light)
    static let amountMedium: Font = .system(.callout).weight(.semibold)
    static let emojiDisplay: Font = .system(size: 48)

    // MARK: - Labels

    static let labelLarge: Font = .system(.subheadline).weight(.semibold)

    // MARK: - Card / Section

    static let cardTitle: Font = .system(.headline).weight(.semibold)
    static let sectionIcon: Font = .system(.title2).weight(.medium)
    static let actionIcon: Font = .system(.title3).weight(.semibold)

    // MARK: - List Row

    static let listRowTitle: Font = .system(.body).weight(.semibold)
    static let listRowSubtitle: Font = .system(.callout).weight(.regular)

    // MARK: - Detail / Metric Labels

    static let detailLabel: Font = .system(.caption).weight(.semibold)
    static let detailLabelBold: Font = .system(.caption).weight(.bold)
    static let metricLabel: Font = .system(.footnote).weight(.semibold)
    static let metricLabelBold: Font = .system(.footnote).weight(.bold)
    static let metricMini: Font = .system(.caption2).weight(.semibold)

    // MARK: - System (SF Pro)

    static let stepSubtitle: Font = .subheadline
    static let bodyLarge: Font = .body
    static let labelMedium: Font = .system(.footnote).weight(.medium)
    static let progressValue: Font = .system(.callout).weight(.bold)
    static let onboardingSubtitle: Font = .body
    static let inputLabel: Font = .system(.footnote).weight(.semibold)
    static let inputValue: Font = .system(.title2).weight(.medium)
    static let inputHelper: Font = .system(.caption).weight(.medium)
    static let tutorialBody: Font = .subheadline
    static let tutorialStep: Font = .system(.footnote).weight(.semibold)
    static let tabLabel: Font = .system(.caption2).weight(.medium)
    static let buttonPrimary: Font = .system(.body).weight(.semibold)
    static let buttonSecondary: Font = .system(.subheadline).weight(.medium)
    static let numpadKey = Font.custom("Poppins-SemiBold", size: 30, relativeTo: .title)
    static let numpadSubtext: Font = .caption2
    static let progressUnit: Font = .system(.caption2).weight(.medium)

    // MARK: - Semantic Aliases (System)

    static let title: Font = .system(.title).weight(.semibold)
    static let title2: Font = .system(.title2).weight(.semibold)
    static let title3: Font = .system(.title3).weight(.semibold)
    static let headline: Font = .headline
    static let subheadline: Font = .subheadline
    static let body: Font = .body
    static let callout: Font = .callout
    static let footnote: Font = .footnote
    static let caption: Font = .caption
    static let caption2: Font = .caption2
}
