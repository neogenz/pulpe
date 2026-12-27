import SwiftUI

struct GlassBackgroundModifier: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.glassEffect(.regular, in: .capsule)
        } else {
            content.background(.ultraThinMaterial, in: Capsule())
        }
    }
}

extension View {
    func glassCapsuleBackground() -> some View {
        modifier(GlassBackgroundModifier())
    }
}

extension ToolbarContent {
    /// Takes a bar item out of the iOS 26 glass it would share with its neighbours, so a control
    /// that draws its own fill (an avatar disc) shows as drawn. Before iOS 26 there is no glass.
    @ToolbarContentBuilder
    func sharedBackgroundHiddenWhereAvailable() -> some ToolbarContent {
        if #available(iOS 26.0, *) {
            sharedBackgroundVisibility(.hidden)
        } else {
            self
        }
    }
}
