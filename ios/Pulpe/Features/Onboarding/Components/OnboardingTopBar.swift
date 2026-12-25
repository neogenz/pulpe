import SwiftUI

/// Back, segmented progress and, from the income step on, the currency chip above every step.
/// The flow owns it, outside the step slide, so it stays put and only the progress advances.
struct OnboardingTopBar: View {
    let state: OnboardingState
    let onBack: () -> Void

    @State private var showCurrencySwap = false

    private var showsCurrencyChip: Bool {
        [.income, .charges, .savings, .budgetPreview].contains(state.currentStep)
    }

    var body: some View {
        HStack(spacing: DesignTokens.Spacing.md) {
            Button(action: onBack) {
                Image(systemName: "chevron.left")
                    .font(PulpeTypography.labelLarge)
                    .foregroundStyle(Color.textPrimary)
                    .frame(width: DesignTokens.TapTarget.minimum, height: DesignTokens.TapTarget.minimum)
                    .background(Color.surfaceContainerLow, in: Circle())
                    .overlay { Circle().strokeBorder(Color.outlineVariant, lineWidth: DesignTokens.BorderWidth.thin) }
            }
            .plainPressedButtonStyle()
            .accessibilityLabel(state.editReturnStep != nil ? "Retour au résumé" : "Retour")

            OnboardingSegmentedProgress(currentStep: state.currentStep, progressSteps: state.progressBarSteps)

            if showsCurrencyChip {
                currencyChip
                    .transition(.blurReplace)
            }
        }
        .animation(DesignTokens.Animation.smoothEaseInOut, value: showsCurrencyChip)
        .sheet(isPresented: $showCurrencySwap) {
            OnboardingCurrencySwapSheet(state: state)
        }
    }

    private var currencyChip: some View {
        Button {
            showCurrencySwap = true
        } label: {
            HStack(spacing: DesignTokens.Spacing.xxs) {
                Text(state.currency.rawValue)
                Image(systemName: "chevron.down").font(PulpeTypography.caption2)
            }
            .font(PulpeTypography.labelLarge)
            .foregroundStyle(Color.textPrimary)
            .padding(.horizontal, DesignTokens.Spacing.md)
            .frame(height: DesignTokens.FrameHeight.chip)
            .background(Color.surface, in: Capsule())
            // 44pt hit area around the 36pt chip (swiftui-hit-areas.md).
            .expandedTapArea()
        }
        .plainPressedButtonStyle()
        .accessibilityLabel("Devise actuelle : \(state.currency.nativeName). Toucher pour changer.")
        .accessibilityIdentifier("onboardingCurrencyChip")
    }
}
