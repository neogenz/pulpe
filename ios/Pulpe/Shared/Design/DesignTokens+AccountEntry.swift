import SwiftUI

extension PulpeTypography {
    /// Title of a full-screen status (V2 « Maintenance », « Mise à jour requise »): Poppins 800 28.
    static let statusPageTitle = Font.custom("Poppins-ExtraBold", size: 28, relativeTo: .title)
    /// Title of a status inside a sheet or a flow (V2 « Mise à jour disponible »): Poppins 700 24.
    static let statusSheetTitle = Font.custom("Poppins-Bold", size: 24, relativeTo: .title2)
    /// Headline inside a sheet (V2 « E-mail envoyé », « Ton mois commence le… »): Poppins 700 21.
    static let sheetHeadline = Font.custom("Poppins-Bold", size: 21, relativeTo: .title3)
}

extension DesignTokens.Tracking {
    /// Full-screen status title (28pt).
    static let statusPage: CGFloat = -0.6
    /// Sheet status title and inline confirmation title.
    static let statusSheet: CGFloat = -0.5
    /// « Nouveau dans Pulpe » (34pt in a sheet).
    static let sheetDisplay: CGFloat = -1
    /// PIN screens' title (28pt).
    static let pinTitle: CGFloat = -0.3
    /// Letter spacing of the recovery key's groups (V2 `.key`).
    static let recoveryKey: CGFloat = 0.5
}

extension PulpeTypography {
    /// Initial in the Compte avatar (V2 `.prof .av`: 26pt, 700).
    static let profileInitial: Font = .system(size: 26, weight: .bold)
    /// First name on the Compte card (V2 `.prof b`: 20pt, 700).
    static let profileName: Font = .system(.title3).weight(.bold)
    /// Initial in the PIN screen's avatar (V2 `.pin .av`: 24pt, 700).
    static let pinInitial: Font = .system(size: 24, weight: .bold)
    /// Welcome title on the forest (V2: Poppins 36, 800).
    static let welcomeTitle = Font.custom("Poppins-ExtraBold", size: 36, relativeTo: .largeTitle)
    /// Small grey line of a welcome sticker (V2 `.oz-stk .s`: 13, 500).
    static let stickerDetail: Font = .system(.footnote).weight(.medium)
    /// Amount on a welcome sticker (V2 `.oz-stk b`: Poppins 14, 800).
    static let stickerAmount = Font.custom("Poppins-ExtraBold", size: 14, relativeTo: .footnote)
    /// « Ta clé de récupération » (V2: Poppins 26, 700).
    static let recoveryKeyTitle = Font.custom("Poppins-Bold", size: 26, relativeTo: .title)
    /// The recovery key shown once, four groups a line. The board says 18pt; body (17pt) keeps
    /// the key growing with Dynamic Type, which matters more on the one screen that shows it.
    static let recoveryKeyGroups: Font = .system(.body, design: .monospaced).weight(.semibold)
}

extension PulpeTypography {
    /// A tag in « Mes tags » (V2 `.tagrow`: 16pt, 500).
    static let tagRowName: Font = .system(.callout).weight(.medium)
}

extension PulpeTypography {
    /// A day of the pay-day grid (V2 `.dgrid b`): Poppins 700 16.
    static let payDayNumber = Font.custom("Poppins-Bold", size: 16, relativeTo: .callout)
    /// The budget's date range under the grid (V2 `.prev b`): Poppins 700 17.
    static let payDayRange = Font.custom("Poppins-Bold", size: 17, relativeTo: .body)
}

extension DesignTokens.Control {
    /// Height of the pay-day sheet on its first detent: the board shows the grid, the range
    /// and the button without covering the whole screen.
    static let payDaySheetFraction: CGFloat = 0.85
    /// A star of the feedback rating at the default text size (V2 `.stars svg`).
    static let ratingStar: CGFloat = 30
}

extension PulpeTypography {
    /// Title of one change in « Nouveautés » (V2 `.wn h4`: 18pt, 700). The body size, not a
    /// fixed 18pt, so the title still grows with Dynamic Type.
    static let noteTitle: Font = .system(.body).weight(.bold)
}

extension PulpeTypography {
    /// Title in the forest zone of the login screen (V2 « Content de te revoir »): Poppins 800 30.
    static let authTitle = Font.custom("Poppins-ExtraBold", size: 30, relativeTo: .largeTitle)
}

extension DesignTokens.Control {
    /// Icon disc of a confirmation inside a sheet (V2 « E-mail envoyé », « Clé de récupération »).
    static let sheetStatusDisc: CGFloat = 56
}

extension DesignTokens.Numpad {
    /// Clear space between two keys of a row (V2: keys 78pt on a 104pt step).
    static let columnGap: CGFloat = 26
    /// Clear space between two PIN dots (V2 `.dots`).
    static let dotGap: CGFloat = 18
}

extension DesignTokens {
    /// Line height of a Poppins title that wraps, as a multiple of its size. The font's own is 1.5.
    enum TitleLineHeight {
        /// Welcome (36pt, 38 between lines) and « Nouveau dans Pulpe » (34pt, 36).
        static let display: CGFloat = 1.06
        /// Question of an onboarding step (26pt, 30 between lines).
        static let question: CGFloat = 1.15
    }
}

extension View {
    /// Tightens the lines of a title that wraps. Before iOS 26 there is no public way to go under
    /// the font's own height: the title keeps it.
    @ViewBuilder
    func titleLineHeight(_ factor: CGFloat) -> some View {
        if #available(iOS 26.0, *) {
            lineHeight(.multiple(factor: factor))
        } else {
            self
        }
    }
}
