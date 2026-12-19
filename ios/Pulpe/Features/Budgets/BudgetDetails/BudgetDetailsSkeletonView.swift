import SwiftUI

/// Skeleton placeholder rendered while `BudgetDetailsView` waits for its first payload.
/// Mirrors the loaded layout region by region so the loading→loaded transition keeps the
/// same anchors: the flat hero (figure, label, split bar, legend), the filter rail, then the
/// grouped sections. The month's name lives in the navigation bar, not in the page.
struct BudgetDetailsSkeletonView: View {
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
                hero
                    .padding(.horizontal, DesignTokens.Spacing.lg)
                    .padding(.top, DesignTokens.HeroAmount.pageTopInset)
                filterRailSkeleton
                    .padding(.top, DesignTokens.Spacing.xl)
                ForEach(0..<3, id: \.self) { _ in sectionSkeleton }
                Color.clear.frame(height: DesignTokens.Spacing.lg)
            }
        }
        .scrollContentBackground(.hidden)
        .shimmering()
        .pulpeBackground()
        .accessibilityLabel("Chargement du budget")
    }

    // MARK: - Hero

    /// Same slots and order as `BudgetDetailHero`, flat on the paper: the figure, its label, the
    /// split bar, then the one-line legend. No hand note: it is conditional once loaded.
    private var hero: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            SkeletonShape(
                width: DesignTokens.Skeleton.extraLongTextWidth,
                height: DesignTokens.Skeleton.displayHeight,
                cornerRadius: DesignTokens.CornerRadius.sm
            )
            SkeletonShape(
                width: DesignTokens.Skeleton.mediumTextWidth,
                height: DesignTokens.Skeleton.captionHeight
            )
            SkeletonShape(
                height: DesignTokens.ProgressBar.thickHeight,
                cornerRadius: DesignTokens.ProgressBar.thickHeight / 2
            )
            SkeletonShape(
                width: DesignTokens.Skeleton.longTextWidth,
                height: DesignTokens.Skeleton.captionHeight
            )
        }
        .padding(.horizontal, DesignTokens.Spacing.xs)
        .frame(maxWidth: .infinity, alignment: .leading)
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
            HStack(spacing: DesignTokens.Spacing.xxs) {
                SkeletonShape(
                    width: DesignTokens.Skeleton.shortTextWidth,
                    height: DesignTokens.Skeleton.sectionHeight
                )
                SkeletonShape(
                    width: DesignTokens.Skeleton.numericWidth,
                    height: DesignTokens.Skeleton.captionHeight
                )
            }

            VStack(spacing: DesignTokens.Spacing.none) {
                ForEach(0..<3, id: \.self) { index in
                    if index > 0 {
                        Divider().padding(.leading, DesignTokens.ListRow.dividerInset)
                    }
                    rowSkeleton
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .pulpeRowCard()
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
        .padding(.top, DesignTokens.Spacing.xxl)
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
