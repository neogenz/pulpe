import SwiftUI

// MARK: - Staggered Entrance Modifier

private struct StaggeredEntranceModifier: ViewModifier {
    let isVisible: Bool
    let index: Int

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .opacity(isVisible ? 1 : 0)
            .animation(
                reduceMotion
                    ? .none
                    : .easeOut(duration: DesignTokens.Animation.normal)
                        .delay(Double(index) * DesignTokens.Animation.staggerStep),
                value: isVisible
            )
    }
}

extension View {
    /// Staggered entrance animation: fades in with a delay based on `index`.
    func staggeredEntrance(isVisible: Bool, index: Int) -> some View {
        modifier(StaggeredEntranceModifier(isVisible: isVisible, index: index))
    }
}
