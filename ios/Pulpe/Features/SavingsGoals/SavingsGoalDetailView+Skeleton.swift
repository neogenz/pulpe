import SwiftUI

/// Loading state for the goal detail. Same slots and paddings as `content(progress:)`, flat on
/// the paper: the hero, then titled cards, so nothing moves when the data lands.
struct SavingsGoalDetailSkeletonView: View {
    /// Room over the figure for « encore 7 mois », which only a goal with a deadline has.
    var hasNote = true

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                PageHeroSkeleton(barGap: DesignTokens.Spacing.xs)
                sectionSkeleton
                sectionSkeleton
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .padding(.top, hasNote ? DesignTokens.HeroAmount.pageTopInset : DesignTokens.Spacing.sm)
            .padding(.bottom, DesignTokens.Spacing.lg)
        }
        .scrollContentBackground(.hidden)
        .shimmering()
        .accessibilityLabel("Préparation de ton objectif")
        .accessibilityIdentifier("savingsGoalDetailSkeletonRoot")
    }

    /// « Ce mois-ci », « À venir »: a section title over a card of one row.
    private var sectionSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonLine(font: PulpeTypography.sectionTitle, width: DesignTokens.Skeleton.mediumTextWidth)
                .padding(.horizontal, DesignTokens.Spacing.xs)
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
