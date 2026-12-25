import SwiftUI

extension View {
    /// A list row that picks what the pane beside the list shows (the open iPhone Duo) instead
    /// of pushing a page. The row picked reads as a lifted tile on the bare canvas;
    /// content that marks its own selection opts out with `lifts: false`.
    func selectsBesidePane(isSelected: Bool, lifts: Bool = true, action: @escaping () -> Void) -> some View {
        modifier(PaneSelectionModifier(isSelected: isSelected, lifts: lifts, action: action))
    }
}

/// Bleeds past the text column so the row reads as a lifted tile.
struct PaneSelectionTile: View {
    var body: some View {
        RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.button, style: .continuous)
            .fill(Color.surfaceContainerLowest)
            .pulpeCardBorder(cornerRadius: DesignTokens.CornerRadius.button)
            .padding(.horizontal, -DesignTokens.Spacing.sm)
    }
}

private struct PaneSelectionModifier: ViewModifier {
    let isSelected: Bool
    let lifts: Bool
    let action: () -> Void

    func body(content: Content) -> some View {
        content
            .background {
                if isSelected, lifts { PaneSelectionTile() }
            }
            .contentShape(Rectangle())
            // A tap, not a Button: a swipe that starts on the list means « back » on the page
            // beside it, and a Button still fires when the finger lifts inside a wide row.
            .onTapGesture(perform: action)
            .accessibilityElement(children: .combine)
            .accessibilityAction(.default, action)
            .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : .isButton)
    }
}
