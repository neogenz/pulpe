import SwiftUI

/// The top of a month's, a goal's or a model's page on its way: the figure, its caption row, the
/// bar and its legend, each as tall as what replaces it.
struct PageHeroSkeleton: View {
    /// Extra room over the bar, on a goal's page.
    var barGap = DesignTokens.Spacing.none

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            HeroAmount(amount: 0, currency: .chf)
                .hidden()
                .overlay(alignment: .leading) {
                    SkeletonShape(width: DesignTokens.Skeleton.longTextWidth, height: DesignTokens.Spacing.sectionGap)
                }
            SkeletonLine(font: PulpeTypography.subheadline, width: DesignTokens.Skeleton.longTextWidth)
                .frame(minHeight: DesignTokens.TapTarget.minimum)
            SkeletonShape(height: DesignTokens.ProgressBar.heroHeight, cornerRadius: .infinity)
                .padding(.top, barGap)
            HStack {
                SkeletonLine(font: PulpeTypography.legendAmount, width: DesignTokens.Skeleton.compactTextWidth)
                Spacer()
                SkeletonLine(font: PulpeTypography.legendAmount, width: DesignTokens.Skeleton.mediumTextWidth)
            }
        }
        .padding(.horizontal, DesignTokens.Spacing.xs)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
