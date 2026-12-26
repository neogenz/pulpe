import SwiftUI

/// Lays tiles side by side, and stacks them once accessibility text sizes no longer fit.
struct HeroMetricTileRow<Content: View>: View {
    @ViewBuilder let content: () -> Content

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: DesignTokens.Spacing.sm) { content() }
            VStack(spacing: DesignTokens.Spacing.sm) { content() }
        }
    }
}
