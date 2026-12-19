import SwiftUI

extension DesignTokens {
    /// Entrée boards (onboarding, auth): a forest zone on top, a light card pulled up over it.
    enum Entry {
        /// Radius of the light card's top corners, and how far it overlaps the zone (V2 `cz`).
        static let cardRadius: CGFloat = 28
        /// Budget ring diameter and stroke (V2 `ring`).
        static let ringSize: CGFloat = 184
        static let ringStroke: CGFloat = 14
        /// Clear space between two ring segments, cap to cap.
        static let ringSegmentGap: CGFloat = 5
        /// Overflow arc around the ring on "À combler".
        static let ringOverflowGap: CGFloat = 12
        static let ringOverflowStroke: CGFloat = 6
        /// Segment of the step progress bar.
        static let progressSegmentHeight: CGFloat = 5
        /// Grey disc leading a step's amount row (V2 `icon-disc sm`).
        static let rowIconDisc: CGFloat = 28
        /// Round icon disc of a status screen or sheet header.
        static let iconDisc: CGFloat = 52
        /// Width cap of a full-screen entry column: on a wide screen (the open iPhone Duo) the
        /// buttons stay a button's width instead of spanning ~575pt.
        static let columnMaxWidth: CGFloat = 480
        /// Centered dialog card (V2 « Clé · consentement »): width cap, icon disc, entrance scale.
        static let dialogMaxWidth: CGFloat = 300
        static let dialogIconDisc: CGFloat = 36
        static let dialogIconGlyph: CGFloat = 18
        static let dialogEntranceScale: CGFloat = 0.96
        /// Numbered square of a steps card (V2 « PIN · récupération »).
        static let stepBadge: CGFloat = 28
        /// Each welcome sticker leans its own way: the tilt is what reads as a sticker laid
        /// on the page rather than a card that slipped out of the layout.
        static let stickerTiltTopLeading: Double = -6
        static let stickerTiltTrailing: Double = 5
        static let stickerTiltBottomLeading: Double = -3
    }
}

extension PulpeTypography {
    /// Question of an onboarding card (V2 `cz h1`): Poppins 800 26.
    static let entryTitle = Font.custom("Poppins-ExtraBold", size: 26, relativeTo: .title)
    /// Amount inside the ring (V2): Poppins 800 32.
    static let ringAmount = Font.custom("Poppins-ExtraBold", size: 32, relativeTo: .title).monospacedDigit()
}

extension DesignTokens.Control {
    /// Caret beside a page's typed figure, at the month's size (V2 `.sx-caret`).
    static let pageCaretHeight: CGFloat = 50
}

extension PulpeTypography {
    /// « 0 » of an empty amount in a step's row (V2 `onb-amt.ph`): Poppins 500 17.
    static let amountPlaceholder = Font.custom("Poppins-Medium", size: 17, relativeTo: .body)
}
