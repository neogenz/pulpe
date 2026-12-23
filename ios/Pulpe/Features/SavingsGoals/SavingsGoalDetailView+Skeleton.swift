import SwiftUI

/// Loading state for the goal detail. Same slots and paddings as `content(progress:)`, flat on
/// the paper: the hero, then titled cards, so nothing moves when the data lands.
struct SavingsGoalDetailSkeletonView: View {
    /// Room over the figure for « encore 7 mois », which only a goal with a deadline has.
    var hasNote = true
    /// The progression the list last read: which lines the page will have, never their figures, that
    /// may have changed since. `nil` when it was never read.
    var lastRead: GoalHeroPresentation?

    /// A goal reached, paused or late: a smaller figure, then a card without a title.
    private var isSettled: Bool { lastRead?.isSettled ?? false }
    private var showsNote: Bool { lastRead.map { $0.note != nil } ?? hasNote }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                PageHeroSkeleton(
                    barGap: DesignTokens.Spacing.xs,
                    size: isSettled ? .compact : .month,
                    hasNote: showsNote,
                    showsBar: lastRead.map { $0.bar != nil } ?? true
                )
                if isSettled { cardSkeleton } else { sectionSkeleton }
                sectionSkeleton
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .padding(.top, showsNote ? DesignTokens.HeroAmount.pageTopInset : DesignTokens.Spacing.sm)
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
            cardSkeleton
        }
    }

    private var cardSkeleton: some View {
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

#Preview {
    NavigationStack {
        SavingsGoalDetailSkeletonView()
            .background { Color.appBackground.ignoresSafeArea() }
    }
}
