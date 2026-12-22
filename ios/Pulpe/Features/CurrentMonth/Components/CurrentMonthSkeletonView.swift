import SwiftUI

/// Loading state for the dashboard. Its regions deliberately follow the loaded screen — the
/// centred figure and its lines, the curve, « À faire », a few movement rows —
/// so the transition keeps the same visual anchors.
struct CurrentMonthSkeletonView: View {
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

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
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                VStack(spacing: DesignTokens.Spacing.md) {
                    figure
                    caption
                    sentence
                    SkeletonCurve()
                        .frame(height: DesignTokens.HomeChart.height)
                }
                .padding(.horizontal, DesignTokens.Spacing.lg)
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
                VStack(spacing: DesignTokens.Spacing.none) {
                    figure
                    caption.padding(.top, DesignTokens.HomeHero.noteGap)
                    sentence.padding(.top, DesignTokens.HomePane.sentenceGap)
                }
                .padding(.horizontal, DesignTokens.Spacing.xl)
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

    private var figure: some View {
        SkeletonShape(width: DesignTokens.Skeleton.greetingWidth, height: DesignTokens.Spacing.sectionGap)
    }

    private var caption: some View {
        SkeletonShape(width: DesignTokens.Skeleton.greetingWidth, height: DesignTokens.Spacing.md)
    }

    private var sentence: some View {
        SkeletonShape(width: DesignTokens.Skeleton.greetingWidth, height: DesignTokens.Skeleton.lineHeight)
    }

    private var cards: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
            cardSkeleton(rows: 2)
            cardSkeleton(rows: 3)
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
    }

    private func cardSkeleton(rows: Int) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonShape(width: DesignTokens.Skeleton.greetingWidth, height: DesignTokens.Skeleton.lineHeight)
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
