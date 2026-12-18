import SwiftUI

/// Loading state of the yearly view. Zones, paddings and row heights follow `budgetList`
/// so the arriving data lands on the anchors already drawn.
struct BudgetListSkeletonView: View {
    var body: some View {
        ScrollView {
            VStack(spacing: DesignTokens.Spacing.none) {
                heroZone

                VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                    sectionHeaderSkeleton

                    VStack(spacing: DesignTokens.Spacing.none) {
                        ForEach(0..<3, id: \.self) { index in
                            if index > 0 { Divider() }
                            monthRowSkeleton
                        }
                    }
                    .padding(.horizontal, DesignTokens.Spacing.lg)
                    .pulpeSurfaceCard()
                }
                .padding(.horizontal, DesignTokens.Spacing.lg)
                .padding(.top, DesignTokens.Spacing.xxl)
                .padding(.bottom, DesignTokens.Spacing.lg)
            }
        }
        .shimmering()
        .background { Color.appBackground.ignoresSafeArea() }
        .accessibilityLabel("Chargement des budgets")
    }

    /// The page title, the year segments and the twelve cells, as `yearHeader` and `yearGrid`
    /// lay them out.
    private var heroZone: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
            SkeletonShape(width: DesignTokens.Skeleton.mediumTextWidth, height: DesignTokens.Spacing.sectionGap)
                .padding(.horizontal, DesignTokens.Spacing.xl - DesignTokens.Spacing.lg)
            SkeletonShape(height: DesignTokens.TapTarget.minimum, cornerRadius: DesignTokens.CornerRadius.button)
            Grid(horizontalSpacing: DesignTokens.YearGrid.gap, verticalSpacing: DesignTokens.YearGrid.gap) {
                ForEach(0..<3, id: \.self) { _ in
                    GridRow {
                        ForEach(0..<DesignTokens.YearGrid.columns, id: \.self) { _ in
                            SkeletonShape(
                                height: DesignTokens.YearGrid.cellMinHeight,
                                cornerRadius: DesignTokens.CornerRadius.inset
                            )
                        }
                    }
                }
            }
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
        .padding(.top, DesignTokens.Spacing.sm)
    }

    private var sectionHeaderSkeleton: some View {
        SkeletonShape(
            width: DesignTokens.Skeleton.shortTextWidth,
            height: DesignTokens.Skeleton.lineHeight
        )
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// `BudgetMonthRow`: month over caption, the amount block, the chevron slot.
    private var monthRowSkeleton: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                SkeletonShape(
                    width: DesignTokens.Skeleton.shortTextWidth,
                    height: DesignTokens.Skeleton.lineHeight
                )
                SkeletonShape(
                    width: DesignTokens.Skeleton.compactTextWidth,
                    height: DesignTokens.Skeleton.captionHeight
                )
            }
            Spacer(minLength: DesignTokens.Spacing.sm)
            VStack(alignment: .trailing, spacing: DesignTokens.Spacing.xxs) {
                SkeletonShape(
                    width: DesignTokens.Skeleton.shortTextWidth,
                    height: DesignTokens.Skeleton.lineHeight
                )
                SkeletonShape(
                    width: DesignTokens.Skeleton.compactTextWidth,
                    height: DesignTokens.Skeleton.captionHeight
                )
            }
            chevronSlot
        }
        .padding(.vertical, DesignTokens.Spacing.md)
        .frame(maxWidth: .infinity, minHeight: DesignTokens.ListRow.minHeight, alignment: .leading)
    }

    /// Holds the width the chevron will take, so the amounts don't shift when data lands.
    private var chevronSlot: some View {
        SkeletonShape(
            width: DesignTokens.Spacing.xs,
            height: DesignTokens.Spacing.md,
            cornerRadius: DesignTokens.CornerRadius.xs
        )
    }
}
