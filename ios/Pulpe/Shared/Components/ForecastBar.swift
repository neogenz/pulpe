import SwiftUI

/// Thin bar of a prévision being consumed, in secondary ink (V2 `.meter`); ochre once it overflows.
struct ForecastBar: View {
    let progress: Double
    let isOver: Bool

    var body: some View {
        ZStack(alignment: .leading) {
            Color.progressTrack.clipShape(.capsule)
            ProgressBarShape(progress: CGFloat(progress))
                .fill(isOver ? Color.financialOverBudget : Color.textSecondary)
        }
        .frame(height: DesignTokens.ProgressBar.height)
        .padding(.vertical, DesignTokens.Spacing.xxs)
        .accessibilityHidden(true)
    }
}
