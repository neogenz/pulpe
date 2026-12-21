import SwiftUI

/// Loading state for the goal detail. Same slots and paddings as `content(progress:)`, flat on
/// the paper: the hero, then titled cards, so nothing moves when the data lands.
struct SavingsGoalDetailSkeletonView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                heroSkeleton
                sectionSkeleton
                sectionSkeleton
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .padding(.top, DesignTokens.HeroAmount.pageTopInset)
            .padding(.bottom, DesignTokens.Spacing.lg)
        }
        .scrollContentBackground(.hidden)
        .shimmering()
        .accessibilityLabel("Préparation de ton objectif")
        .accessibilityIdentifier("savingsGoalDetailSkeletonRoot")
    }

    /// `GoalProgressHero`: the figure, its caption row, then the bar over its legend.
    private var heroSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            SkeletonShape(
                width: DesignTokens.Skeleton.extraLongTextWidth,
                height: DesignTokens.Skeleton.displayHeight
            )
            SkeletonShape(
                width: DesignTokens.Skeleton.longTextWidth,
                height: DesignTokens.Skeleton.captionHeight
            )
            .frame(minHeight: DesignTokens.TapTarget.minimum)
            SkeletonShape(height: DesignTokens.GoalHero.barHeight, cornerRadius: .infinity)
                .padding(.top, DesignTokens.Spacing.xs)
            HStack {
                SkeletonShape(
                    width: DesignTokens.Skeleton.numericWidth,
                    height: DesignTokens.Skeleton.captionHeight
                )
                Spacer()
                SkeletonShape(
                    width: DesignTokens.Skeleton.longTextWidth,
                    height: DesignTokens.Skeleton.captionHeight
                )
            }
        }
        .padding(.horizontal, DesignTokens.Spacing.xs)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// « Ce mois-ci », « À venir »: a section title over a card of one row.
    private var sectionSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonShape(
                width: DesignTokens.Skeleton.mediumTextWidth,
                height: DesignTokens.Skeleton.sectionHeight
            )
            HStack(spacing: DesignTokens.Spacing.md) {
                SkeletonCircle(size: DesignTokens.Checkbox.size)
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                    SkeletonShape(
                        width: DesignTokens.Skeleton.mediumTextWidth,
                        height: DesignTokens.Skeleton.lineHeight
                    )
                    SkeletonShape(
                        width: DesignTokens.Skeleton.compactTextWidth,
                        height: DesignTokens.Skeleton.captionHeight
                    )
                }
                Spacer(minLength: DesignTokens.Spacing.sm)
                SkeletonShape(
                    width: DesignTokens.Skeleton.shortTextWidth,
                    height: DesignTokens.Skeleton.lineHeight
                )
            }
            .frame(maxWidth: .infinity, minHeight: DesignTokens.ListRow.minHeight, alignment: .leading)
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .pulpeSurfaceCard()
        }
    }
}

#Preview {
    NavigationStack {
        SavingsGoalDetailSkeletonView()
            .background { Color.appBackground.ignoresSafeArea() }
    }
}
