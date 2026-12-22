import SwiftUI

/// Loading state for the dashboard. Its regions deliberately follow the loaded screen — the
/// centred figure and its lines, the curve, « À faire », a few movement rows —
/// so the transition keeps the same visual anchors.
struct CurrentMonthSkeletonView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                heroSkeleton
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                    cardSkeleton(rows: 2)
                    cardSkeleton(rows: 3)
                }
                .padding(.horizontal, DesignTokens.Spacing.lg)
            }
            .padding(.top, DesignTokens.HomeHero.topInset)
            .padding(.bottom, DesignTokens.Spacing.lg)
        }
        .shimmering()
        .accessibilityLabel("Préparation de ton tableau de bord")
        .accessibilityIdentifier("homeSkeletonRoot")
    }

    /// Figure, its caption and sentence centred, then a line where the curve will be.
    private var heroSkeleton: some View {
        VStack(spacing: DesignTokens.Spacing.md) {
            SkeletonShape(width: DesignTokens.Skeleton.greetingWidth, height: DesignTokens.Spacing.sectionGap)
            SkeletonShape(width: DesignTokens.Skeleton.greetingWidth, height: DesignTokens.Spacing.md)
            SkeletonShape(width: DesignTokens.Skeleton.greetingWidth, height: DesignTokens.Skeleton.lineHeight)
            SkeletonCurve()
                .frame(height: DesignTokens.HomeChart.height)
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
        .frame(maxWidth: .infinity)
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
