import SwiftUI

/// Loading state for « Mon patrimoine ». Mirrors `PageHeader`, `NetWorthHero` and the
/// account group cards without promising conditional elements (Sankey, archives).
struct NetWorthSkeletonView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                headerSkeleton
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                    heroSkeleton
                        .padding(.horizontal, DesignTokens.Spacing.xs)
                    groupSectionSkeleton
                }
                .padding(.horizontal, DesignTokens.Spacing.lg)
            }
            .padding(.vertical, DesignTokens.Spacing.sm)
        }
        .pulpeRootBottomInset()
        .shimmering()
        .accessibilityLabel(AppLocale.string("Préparation de ton patrimoine"))
        .accessibilityIdentifier("netWorthSkeletonRoot")
    }

    /// `PageHeader`: single title line with `xl` horizontal margin.
    private var headerSkeleton: some View {
        SkeletonShape(
            width: DesignTokens.Skeleton.mediumTextWidth,
            height: DesignTokens.Spacing.sectionGap
        )
        .padding(.horizontal, DesignTokens.Spacing.xl)
        .padding(.top, DesignTokens.Spacing.sm)
    }

    /// `NetWorthHero`: subtitle, dominant figure, and the two side totals below.
    private var heroSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonShape(
                width: DesignTokens.Skeleton.shortTextWidth,
                height: DesignTokens.Skeleton.lineHeight
            )
            SkeletonShape(
                width: DesignTokens.Skeleton.extraLongTextWidth,
                height: DesignTokens.Spacing.sectionGap
            )
            HStack(spacing: DesignTokens.Spacing.xl) {
                sideFigureSkeleton
                sideFigureSkeleton
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var sideFigureSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
            SkeletonShape(
                width: DesignTokens.Skeleton.shortTextWidth,
                height: DesignTokens.Skeleton.captionHeight
            )
            SkeletonShape(
                width: DesignTokens.Skeleton.compactTextWidth,
                height: DesignTokens.Skeleton.bodyHeight
            )
        }
    }

    private var groupSectionSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonShape(
                width: DesignTokens.Skeleton.shortTextWidth,
                height: DesignTokens.Skeleton.lineHeight
            )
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
