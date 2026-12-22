import SwiftUI

extension View {
    /// The pinned foot of a figures sheet (« Le calcul », « Suivi du budget »). The lines fade out
    /// above it instead of being sliced by its edge, so the list reads as going on under it.
    func sheetFooter() -> some View {
        padding(.horizontal, DesignTokens.Spacing.xl)
            .padding(.vertical, DesignTokens.Spacing.md)
            .padding(.top, DesignTokens.Spacing.lg)
            .background {
                VStack(spacing: DesignTokens.Spacing.none) {
                    Color.sheetBackground
                        .frame(height: DesignTokens.Spacing.lg)
                        .mask(LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom))
                    Color.sheetBackground
                }
                .ignoresSafeArea(edges: .bottom)
                .allowsHitTesting(false)
            }
    }
}
