import SwiftUI

extension View {
    /// On the open iPhone Duo the navigation bar steps aside as the right pane scrolls and takes the
    /// page's top inset with it: the left pane's title would jump to the edge of the screen.
    @ViewBuilder
    func keepsTopInsetWhileScrolling() -> some View {
        if #available(iOS 27.0, *) {
            toolbarMinimizationSafeAreaAdjustment(.disabled, for: .navigationBar)
        } else {
            self
        }
    }
}
