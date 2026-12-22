import SwiftUI

extension View {
    /// On a form's `ScrollView`: keeps the block tagged `.id(field)` (the field and its message)
    /// whole above the pinned button while it is being typed into. iOS alone only keeps the
    /// cursor's line in view, so the button covered the rest of the field and its error.
    func keepsFocusedFieldVisible<Field: Hashable>(_ focus: FocusState<Field?>.Binding) -> some View {
        modifier(FocusedFieldVisibility(focus: focus))
    }
}

private struct FocusedFieldVisibility<Field: Hashable>: ViewModifier {
    /// What moves the field or the button: the keyboard and its toolbar, which lands after the
    /// focus, and a message that opens under the field.
    private struct Room: Equatable {
        let visibleHeight: CGFloat
        let contentHeight: CGFloat
    }

    let focus: FocusState<Field?>.Binding

    func body(content: Content) -> some View {
        ScrollViewReader { proxy in
            content
                .onScrollGeometryChange(for: Room.self) {
                    Room(
                        visibleHeight: $0.containerSize.height - $0.contentInsets.bottom,
                        contentHeight: $0.contentSize.height
                    )
                } action: { old, new in
                    guard new.visibleHeight < old.visibleHeight || new.contentHeight > old.contentHeight
                    else { return }
                    reveal(focus.wrappedValue, with: proxy)
                }
                .onChange(of: focus.wrappedValue) { _, field in reveal(field, with: proxy) }
        }
    }

    private func reveal(_ field: Field?, with proxy: ScrollViewProxy) {
        guard let field else { return }
        // An explicit anchor: without one, a field under the button still counts as visible.
        withAnimation(DesignTokens.Animation.smoothEaseInOut) { proxy.scrollTo(field, anchor: .center) }
    }
}
