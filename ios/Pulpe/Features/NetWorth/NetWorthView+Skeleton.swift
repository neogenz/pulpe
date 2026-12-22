import SwiftUI

/// Loading state for « Mon patrimoine ». Mirrors `PageHeader`, `NetWorthHero` and the
/// account group cards without promising conditional elements (Sankey, archives).
struct NetWorthSkeletonView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                PageHeader(title: AppLocale.string("Mon patrimoine"))
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                    heroSkeleton
                        .padding(.horizontal, DesignTokens.Spacing.xs)
                    groupSectionSkeleton
                }
                .padding(.horizontal, DesignTokens.Spacing.lg)
                .shimmering()
            }
            .padding(.vertical, DesignTokens.Spacing.sm)
        }
        .pulpeRootBottomInset()
        .accessibilityLabel(AppLocale.string("Préparation de ton patrimoine"))
        .accessibilityIdentifier("netWorthSkeletonRoot")
    }

    /// `NetWorthHero`: subtitle, dominant figure, and the two side totals below.
    private var heroSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonLine(font: PulpeTypography.pageSubtitle, width: DesignTokens.Skeleton.shortTextWidth)
            SkeletonLine(font: PulpeTypography.bigAmount, width: DesignTokens.Skeleton.extraLongTextWidth)
            HStack(spacing: DesignTokens.Spacing.xl) {
                sideFigureSkeleton
                sideFigureSkeleton
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var sideFigureSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
            SkeletonLine(font: PulpeTypography.captionRegular, width: DesignTokens.Skeleton.shortTextWidth)
            SkeletonLine(font: PulpeTypography.rowAmount, width: DesignTokens.Skeleton.compactTextWidth)
        }
    }

    private var groupSectionSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonLine(font: PulpeTypography.sectionTitle, width: DesignTokens.Skeleton.shortTextWidth)
                .padding(.horizontal, DesignTokens.Spacing.xs)
            groupCardSkeleton(rowCount: 3)
            groupCardSkeleton(rowCount: 2)
        }
    }

    private func groupCardSkeleton(rowCount: Int) -> some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            HStack(spacing: DesignTokens.Spacing.sm) {
                SkeletonShape(
                    width: DesignTokens.Skeleton.mediumTextWidth,
                    height: DesignTokens.Skeleton.bodyHeight
                )
                Spacer(minLength: DesignTokens.Spacing.sm)
                SkeletonShape(
                    width: DesignTokens.Skeleton.compactTextWidth,
                    height: DesignTokens.Skeleton.bodyHeight
                )
            }
            .frame(minHeight: DesignTokens.TapTarget.minimum)

            ForEach(0..<rowCount, id: \.self) { _ in
                Divider().overlay(Color.outlineVariant)
                assetRowSkeleton
            }
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
        .pulpeSurfaceCard()
    }

    private var assetRowSkeleton: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                SkeletonShape(
                    width: DesignTokens.Skeleton.mediumTextWidth,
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
        NetWorthSkeletonView()
            .pulpeBackground()
    }
}
