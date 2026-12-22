import SwiftUI

/// Loading state for the goals list. Same regions and paddings as `goalList`: the title and its
/// total line, then the tiles two by two, so nothing shifts when the goals land.
struct SavingsGoalsListSkeletonView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                PageHeader(title: AppLocale.string("Objectifs"))
                Group {
                    SavingsGoalsTotalPlaceholder()
                        .padding(.horizontal, DesignTokens.Spacing.xl)
                        .padding(.top, -DesignTokens.Spacing.md)
                    tiles.padding(.horizontal, DesignTokens.Spacing.lg)
                }
                .shimmering()
            }
            .padding(.vertical, DesignTokens.Spacing.sm)
        }
        .accessibilityLabel("Préparation de tes objectifs")
        .accessibilityIdentifier("savingsGoalsListSkeletonRoot")
    }

    private var tiles: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SkeletonLine(font: PulpeTypography.sectionTitle, width: DesignTokens.Skeleton.shortTextWidth)
                .padding(.horizontal, DesignTokens.Spacing.xs)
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
    }
}

/// Where « 9’400 mis de côté » will be written.
struct SavingsGoalsTotalPlaceholder: View {
    var body: some View {
        SkeletonLine(font: PulpeTypography.subtitleFigure, width: DesignTokens.Skeleton.longTextWidth)
    }
}

#Preview {
    NavigationStack {
        SavingsGoalsListSkeletonView()
            .pulpeBackground()
    }
}
