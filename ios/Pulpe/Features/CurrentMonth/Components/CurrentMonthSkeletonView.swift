import SwiftUI

/// Loading state for the dashboard. Its regions deliberately follow the loaded screen — the
/// centred figure and its lines, the curve, « À faire », a few movement rows —
/// so the transition keeps the same visual anchors.
struct CurrentMonthSkeletonView: View {
    static let sentenceKey = "homeHeroHadSentence"

    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.amountsHidden) private var amountsHidden
    /// Whether the hero last wrote its sentence: a short or overrun month has none.
    @AppStorage(Self.sentenceKey) private var hadSentence = true

    var body: some View {
        Group {
            // The open iPhone Duo loads in the two panes it will show.
            if horizontalSizeClass == .regular { panes } else { page }
        }
        .shimmering()
        .accessibilityLabel("Préparation de ton tableau de bord")
        .accessibilityIdentifier("homeSkeletonRoot")
    }

    private var page: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.HomeHero.todoGap) {
                VStack(spacing: DesignTokens.Spacing.none) {
                    figures(isPane: false)
                    SkeletonCurve()
                        .frame(height: DesignTokens.HomeChart.height)
                        .padding(.horizontal, DesignTokens.Spacing.lg)
                }
                .frame(maxWidth: .infinity)
                cards
            }
            .padding(.top, DesignTokens.HomeHero.topInset)
            .padding(.bottom, DesignTokens.Spacing.lg)
        }
    }

    private var panes: some View {
        HomePanes { pane in
            HomeHeroPaneColumn(pane: pane) {
                SkeletonShape(width: DesignTokens.Skeleton.shortTextWidth, height: DesignTokens.Skeleton.lineHeight)
            } figures: {
                figures(isPane: true)
            } chart: { height in
                SkeletonCurve()
                    .frame(height: height)
                    .padding(.horizontal, DesignTokens.Spacing.lg)
            }
        } details: {
            ScrollView {
                cards.padding(.vertical, DesignTokens.HomeHero.topInset)
            }
        }
    }

    /// The hero's own texts and gaps, with the month off its plan as it most often is: the sentence
    /// on two lines and, on a page that scrolls, the pace on two more.
    private func figures(isPane: Bool) -> some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            HeroAmount(amount: 0, currency: .chf, alignment: .center, size: .home)
                .hidden()
                .overlay {
                    SkeletonShape(width: DesignTokens.Skeleton.longTextWidth, height: DesignTokens.Spacing.sectionGap)
                }
            SkeletonLine(font: PulpeTypography.callout, width: DesignTokens.Skeleton.longTextWidth)
                .padding(.top, DesignTokens.HomeHero.noteGap)
            if hadSentence {
                VStack(spacing: DesignTokens.Spacing.xs) {
                    twoLines(PulpeTypography.verdictSentence)
                        .dynamicTypeSize(...DynamicTypeSize.accessibility3)
                    // With amounts hidden, the pace is not written.
                    if !isPane, !amountsHidden { twoLines(PulpeTypography.callout) }
                }
                .padding(.top, isPane ? DesignTokens.HomePane.sentenceGap : DesignTokens.HomeHero.sentenceGap)
            }
            SkeletonLine(font: PulpeTypography.labelLarge, width: DesignTokens.Skeleton.compactTextWidth)
                .frame(minHeight: DesignTokens.TapTarget.minimum)
                .padding(.top, isPane ? DesignTokens.HomePane.linkGap : DesignTokens.Spacing.none)
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
    }

    private func twoLines(_ font: Font) -> some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            SkeletonLine(font: font, width: DesignTokens.Skeleton.extraLongTextWidth)
            SkeletonLine(font: font, width: DesignTokens.Skeleton.longTextWidth)
        }
    }

    private var cards: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
            cardSkeleton(rows: 2)
            cardSkeleton(rows: 3)
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
    }

    private func cardSkeleton(rows: Int) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.compactGap) {
            SkeletonLine(font: PulpeTypography.sectionTitle, width: DesignTokens.Skeleton.shortTextWidth)
                .padding(.leading, DesignTokens.Spacing.xs)
            VStack(spacing: DesignTokens.Spacing.none) {
                ForEach(0..<rows, id: \.self) { index in
                    if index > 0 { Divider() }
                    rowSkeleton
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .pulpeSurfaceCard()
        }
    }

    /// Disc, name over metadata, amount opposite: the shape every ledger row has.
    private var rowSkeleton: some View {
        HStack(spacing: DesignTokens.Spacing.lg) {
            SkeletonCircle(size: DesignTokens.IconSize.badge)
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                SkeletonShape(width: DesignTokens.Skeleton.greetingWidth, height: DesignTokens.Skeleton.lineHeight)
                SkeletonShape(width: DesignTokens.Skeleton.greetingWidth / 2, height: DesignTokens.Spacing.md)
            }
            Spacer()
            SkeletonShape(width: DesignTokens.Skeleton.greetingWidth / 2, height: DesignTokens.Skeleton.lineHeight)
        }
        .padding(.vertical, DesignTokens.Spacing.md)
    }
}
