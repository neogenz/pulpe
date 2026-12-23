import SwiftUI

/// Loading state for the goal detail. Same slots and paddings as `content(progress:)`, flat on
/// the paper: the hero, then titled cards, so nothing moves when the data lands.
struct SavingsGoalDetailSkeletonView: View {
    /// `nil` while the list itself loads: no goal is known yet.
    var goal: SavingsGoal?
    /// The progression the list last read: which lines the page will have, never their figures, that
    /// may have changed since. Never read, the goal itself says most of it.
    var lastRead: GoalHeroPresentation?
    var payDayOfMonth: Int?

    private func monthsToDeadline(from date: Date) -> Int {
        goal?.targetDateValue.map { Self.monthsToDeadline($0, on: date, payDayOfMonth: payDayOfMonth) } ?? 0
    }

    /// Budget months from the one being lived to the deadline's: below 0, the server calls the goal late.
    static func monthsToDeadline(_ deadline: Date, on date: Date, payDayOfMonth: Int?) -> Int {
        let months = [deadline, date].map {
            BudgetPeriodCalculator.periodIndex(
                BudgetPeriodCalculator.periodForDate($0, payDayOfMonth: payDayOfMonth)
            )
        }
        return months[0] - months[1]
    }

    /// A goal reached, paused or late: a smaller figure, then a card without a title.
    private var isSettled: Bool {
        lastRead?.isSettled ?? goal.map { $0.status != .active || monthsToDeadline(from: Date()) < 0 } ?? false
    }
    /// Room over the figure for « encore 7 mois »: months left after the one being lived, or after the goal's
    /// first when it is still to come.
    private var showsNote: Bool {
        lastRead.map { $0.note != nil } ?? goal.map {
            !isSettled && monthsToDeadline(from: max(Date(), $0.startDateValue ?? .distantPast)) > 0
        } ?? true
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                PageHeroSkeleton(
                    barGap: DesignTokens.Spacing.xs,
                    size: isSettled ? .compact : .month,
                    hasNote: showsNote,
                    showsBar: lastRead.map { $0.bar != nil } ?? goal.map { $0.targetAmount != nil } ?? true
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
