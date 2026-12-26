import SwiftUI

/// Skeleton placeholder rendered while `BudgetDetailsView` waits for its first payload.
/// Mirrors the loaded layout region by region so the loading→loaded transition keeps the
/// same anchors: the flat hero (figure, label, split bar, legend), the filter rail, then the
/// grouped sections. The month's name lives in the navigation bar, not in the page.
struct BudgetDetailsSkeletonView: View {
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
                PageHeroSkeleton(hasNote: true)
                    .padding(.horizontal, DesignTokens.Spacing.lg)
                    .padding(.top, DesignTokens.HeroAmount.pageTopInset)
                filterRailSkeleton
                    .padding(.top, DesignTokens.Spacing.xxl)
                ForEach(0..<3, id: \.self) { _ in sectionSkeleton }
                Color.clear.frame(height: DesignTokens.Spacing.lg)
            }
        }
        .scrollContentBackground(.hidden)
        .shimmering()
        .pulpeBackground()
        .accessibilityLabel("Chargement du budget")
    }

    // MARK: - Filter rail

    /// `BudgetTypeFilter`: three chips, the first one wider.
    private var filterRailSkeleton: some View {
        HStack(spacing: DesignTokens.ChipMetrics.Standard.interChipGap) {
            chipSkeleton(width: DesignTokens.Skeleton.compactTextWidth)
            chipSkeleton(width: DesignTokens.Skeleton.mediumTextWidth)
            chipSkeleton(width: DesignTokens.Skeleton.shortTextWidth)
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
    }

    /// A `PulpeChip` at `.standard` size: a 36pt capsule.
    private func chipSkeleton(width: CGFloat) -> some View {
        SkeletonShape(
            width: width + DesignTokens.ChipMetrics.Standard.horizontalPadding * 2,
            height: DesignTokens.FrameHeight.chip,
            cornerRadius: .infinity
        )
    }

    // MARK: - Section + rows

    /// One `BudgetMixedSection`: header over a single grouped card of divider-separated rows.
    private var sectionSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            SkeletonLine(font: PulpeTypography.sectionTitle, width: DesignTokens.Skeleton.shortTextWidth)
                .padding(.horizontal, DesignTokens.Spacing.xs)

            VStack(spacing: DesignTokens.Spacing.none) {
                ForEach(0..<3, id: \.self) { index in
                    if index > 0 {
                        LedgerRowDivider()
                    }
                    rowSkeleton
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .pulpeRowCard()
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
        .padding(.top, DesignTokens.Spacing.xxl + DesignTokens.Spacing.xs)
    }

    /// Mirrors `BudgetLineMixedRow`: pointing ring, name over metadata, amount opposite.
    private var rowSkeleton: some View {
        HStack(spacing: DesignTokens.Spacing.md) {
            SkeletonCircle(size: DesignTokens.Checkbox.size)
                .frame(width: DesignTokens.TapTarget.minimum)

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
        .padding(.vertical, DesignTokens.ListRow.verticalPadding + DesignTokens.Spacing.xxs)
        .frame(maxWidth: .infinity, minHeight: DesignTokens.ListRow.minHeight, alignment: .leading)
    }
}
