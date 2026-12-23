import SwiftUI

/// The top of a month's, a goal's or a model's page on its way: the figure, its caption row, the
/// bar and its legend, each as tall as what replaces it.
struct PageHeroSkeleton: View {
    /// Extra room over the bar, on a goal's page.
    var barGap = DesignTokens.Spacing.none
    var size = HeroAmount.Size.month
    /// A note is written over the figure, on a line of its own at the largest texts.
    var hasNote = false
    /// A goal without a target has neither bar nor legend.
    var showsBar = true

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    /// Like the pages, which stop sharing a line at these sizes.
    private var stacks: Bool { dynamicTypeSize.isAccessibilitySize }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            if hasNote, stacks {
                SkeletonLine(font: PulpeTypography.handNote, width: DesignTokens.Skeleton.mediumTextWidth)
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
            HeroAmount(amount: 0, currency: .chf, size: size)
                .hidden()
                .overlay(alignment: .leading) {
                    SkeletonShape(width: DesignTokens.Skeleton.longTextWidth, height: DesignTokens.Spacing.sectionGap)
                }
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                SkeletonLine(font: PulpeTypography.subheadline, width: DesignTokens.Skeleton.longTextWidth)
                if stacks {
                    SkeletonLine(font: PulpeTypography.labelLarge, width: DesignTokens.Skeleton.mediumTextWidth)
                }
            }
            .frame(minHeight: DesignTokens.TapTarget.minimum)
            if showsBar {
                SkeletonShape(height: DesignTokens.ProgressBar.heroHeight, cornerRadius: .infinity)
                    .padding(.top, barGap)
                legend
            }
        }
        .padding(.horizontal, DesignTokens.Spacing.xs)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var legend: some View {
        let layout = stacks
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: DesignTokens.Spacing.xs))
            : AnyLayout(HStackLayout())
        return layout {
            SkeletonLine(font: PulpeTypography.legendAmount, width: DesignTokens.Skeleton.compactTextWidth)
            if !stacks { Spacer() }
            SkeletonLine(font: PulpeTypography.legendAmount, width: DesignTokens.Skeleton.mediumTextWidth)
        }
    }
}
