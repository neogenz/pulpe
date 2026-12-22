import SwiftUI

/// Loading state for an element's detail (`AssetDetailView`). Mirrors `PageHeader`,
/// `summary` (hero figure, last entry caption, actions) and the history card.
struct AssetDetailSkeletonView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                headerSkeleton
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                    summarySkeleton
                    historySkeleton
                }
                .padding(.horizontal, DesignTokens.Spacing.lg)
            }
            .padding(.vertical, DesignTokens.Spacing.sm)
        }
        .pulpeRootBottomInset()
        .shimmering()
        .accessibilityLabel(AppLocale.string("Préparation du détail du compte"))
        .accessibilityIdentifier("assetDetailSkeletonRoot")
    }

    /// `PageHeader`: account name over Type subtitle.
    private var headerSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            SkeletonShape(
                width: DesignTokens.Skeleton.longTextWidth,
                height: DesignTokens.Spacing.sectionGap
            )
            SkeletonShape(
                width: DesignTokens.Skeleton.shortTextWidth,
                height: DesignTokens.Spacing.md
            )
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
        .padding(.top, DesignTokens.Spacing.sm)
    }

    /// `summary`: hero value, last-entry caption and the action buttons.
    private var summarySkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonShape(
                width: DesignTokens.Skeleton.extraLongTextWidth,
                height: DesignTokens.Spacing.sectionGap
            )
            SkeletonShape(
                width: DesignTokens.Skeleton.longTextWidth,
                height: DesignTokens.Skeleton.captionHeight
            )
            HStack(spacing: DesignTokens.Spacing.md) {
                SkeletonShape(
                    width: DesignTokens.Skeleton.shortTextWidth,
                    height: DesignTokens.TapTarget.minimum
                )
                SkeletonShape(
                    width: DesignTokens.Skeleton.mediumTextWidth,
                    height: DesignTokens.TapTarget.minimum
                )
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// `history`: section header and 4 placeholder history lines inside one surface card.
    private var historySkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonShape(
                width: DesignTokens.Skeleton.shortTextWidth,
                height: DesignTokens.Skeleton.lineHeight
            )
            VStack(spacing: DesignTokens.Spacing.none) {
                ForEach(0..<4, id: \.self) { index in
                    if index > 0 { Divider().overlay(Color.outlineVariant) }
                    historyRowSkeleton
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .pulpeSurfaceCard()
        }
    }

    private var historyRowSkeleton: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                SkeletonShape(
                    width: DesignTokens.Skeleton.longTextWidth,
                    height: DesignTokens.Skeleton.bodyHeight
                )
                SkeletonShape(
                    width: DesignTokens.Skeleton.shortTextWidth,
                    height: DesignTokens.Skeleton.captionHeight
                )
            }
            Spacer(minLength: DesignTokens.Spacing.sm)
            SkeletonShape(
                width: DesignTokens.Skeleton.compactTextWidth,
                height: DesignTokens.Skeleton.bodyHeight
            )
        }
        .padding(.vertical, DesignTokens.Spacing.md)
        .frame(maxWidth: .infinity, minHeight: DesignTokens.ListRow.minHeight, alignment: .leading)
    }
}

#Preview {
    NavigationStack {
        AssetDetailSkeletonView()
            .pulpeBackground()
    }
}
