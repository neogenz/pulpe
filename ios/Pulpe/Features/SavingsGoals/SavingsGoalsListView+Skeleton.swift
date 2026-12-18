import SwiftUI

/// Loading state for the goals list. Same regions and paddings as `goalList`: the title and its
/// total line, then the tiles two by two, so nothing shifts when the goals land.
struct SavingsGoalsListSkeletonView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                headerSkeleton
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                    SkeletonShape(
                        width: DesignTokens.Skeleton.shortTextWidth,
                        height: DesignTokens.Skeleton.lineHeight
                    )
                    Grid(horizontalSpacing: DesignTokens.GoalTile.gap, verticalSpacing: DesignTokens.GoalTile.gap) {
                        ForEach(0..<2, id: \.self) { _ in
                            GridRow {
                                ForEach(0..<2, id: \.self) { _ in
                                    SkeletonShape(
                                        height: DesignTokens.GoalTile.minHeight,
                                        cornerRadius: DesignTokens.CornerRadius.surface
                                    )
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, DesignTokens.Spacing.lg)
            }
            .padding(.vertical, DesignTokens.Spacing.sm)
        }
        .shimmering()
        .accessibilityLabel("Préparation de tes objectifs")
        .accessibilityIdentifier("savingsGoalsListSkeletonRoot")
    }

    /// `PageHeader` then the total line under it, `xl` margin.
    private var headerSkeleton: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonShape(width: DesignTokens.Skeleton.mediumTextWidth, height: DesignTokens.Spacing.sectionGap)
            SkeletonShape(width: DesignTokens.Skeleton.longTextWidth, height: DesignTokens.Skeleton.lineHeight)
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
    }
}

#Preview {
    NavigationStack {
        SavingsGoalsListSkeletonView()
            .pulpeBackground()
    }
}
