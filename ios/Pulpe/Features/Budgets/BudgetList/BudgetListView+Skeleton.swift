import SwiftUI

/// Loading state of the yearly view. Zones, paddings and row heights follow `budgetList`
/// so the arriving data lands on the anchors already drawn.
struct BudgetListSkeletonView: View {
    /// Beside the month, the rows carry no chevron.
    var isBesideDetail = false

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
                PageHeader(title: AppLocale.string("Budgets"))
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
                    SkeletonShape(
                        height: DesignTokens.FrameHeight.chip + 2 * DesignTokens.Control.segmentedPadding,
                        cornerRadius: DesignTokens.FrameHeight.chip
                    )
                    yearGrid.padding(.top, DesignTokens.Spacing.lg)
                    months.padding(.top, DesignTokens.Spacing.xxl)
                }
                .padding(.horizontal, DesignTokens.Spacing.lg)
                .shimmering()
            }
            .padding(.top, DesignTokens.Spacing.sm)
            .padding(.bottom, DesignTokens.Spacing.lg)
        }
        .background { Color.appBackground.ignoresSafeArea() }
        .accessibilityLabel("Chargement des budgets")
    }

    private var yearGrid: some View {
        let columns = YearMonthGrid.columns(for: dynamicTypeSize)
        return VStack(alignment: .leading, spacing: DesignTokens.YearGrid.captionGap) {
            Grid(horizontalSpacing: DesignTokens.YearGrid.gap, verticalSpacing: DesignTokens.YearGrid.gap) {
                ForEach(0..<12 / columns, id: \.self) { _ in
                    GridRow {
                        ForEach(0..<columns, id: \.self) { _ in
                            SkeletonShape(
                                height: DesignTokens.YearGrid.cellMinHeight,
                                cornerRadius: DesignTokens.CornerRadius.inset
                            )
                        }
                    }
                }
            }
            SkeletonLine(font: PulpeTypography.captionRegular, width: DesignTokens.Skeleton.longTextWidth)
                .padding(.horizontal, DesignTokens.Spacing.xs)
        }
    }

    private var months: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            SkeletonLine(font: PulpeTypography.sectionTitle, width: DesignTokens.Skeleton.shortTextWidth)
                .padding(.horizontal, DesignTokens.Spacing.xs)
            VStack(spacing: DesignTokens.Spacing.none) {
                ForEach(0..<3, id: \.self) { index in
                    if index > 0 { FormRowDivider() }
                    monthRow
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .pulpeSurfaceCard()
        }
    }

    /// `BudgetMonthRow`: month over caption, the amount block, the chevron.
    private var monthRow: some View {
        HStack(spacing: DesignTokens.Spacing.md) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                SkeletonLine(font: PulpeTypography.rowTitle, width: DesignTokens.Skeleton.shortTextWidth)
                SkeletonLine(font: PulpeTypography.captionRegular, width: DesignTokens.Skeleton.compactTextWidth)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: DesignTokens.Spacing.xxs) {
                SkeletonLine(font: PulpeTypography.rowAmount, width: DesignTokens.Skeleton.shortTextWidth)
                SkeletonLine(font: PulpeTypography.captionRegular, width: DesignTokens.Skeleton.compactTextWidth)
            }
            if !isBesideDetail { RowChevron().hidden() }
        }
        .padding(.vertical, DesignTokens.ListRow.verticalPadding + DesignTokens.Spacing.xxs)
        .frame(minHeight: DesignTokens.ListRow.minHeight)
    }
}
