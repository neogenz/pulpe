import SwiftUI

/// The open iPhone Duo's two panes: a list stays beside the page it opens, so picking another
/// row swaps the page instead of going back and forth. Two stacks rather than a
/// `NavigationSplitView`: on the Duo the split view keeps its own 320pt sidebar and, in
/// portrait, slides it over the page instead of beside it.
struct ListBesideDetail<List: View, Detail: View>: View {
    /// The section's path: the page beside the list pushes on it.
    @Binding var path: NavigationPath
    @ViewBuilder let list: List
    @ViewBuilder let detail: Detail

    @State private var listTopInset: CGFloat = 0
    @State private var detailTopInset: CGFloat = 0
    @State private var titleLineHeight: CGFloat = 0

    var body: some View {
        HStack(spacing: 0) {
            NavigationStack {
                list
                    .safeAreaPadding(.top, ListPaneTitle.drop(
                        listTopInset: listTopInset, detailTopInset: detailTopInset, lineHeight: titleLineHeight
                    ))
                    // Nothing sits in the list's bar: hidden, it leaves the large title level with
                    // the page's.
                    .toolbar(.hidden, for: .navigationBar)
                    .pulpeStatusBarBlur()
                    // The list never reaches the window's trailing edge, yet its stack inherits
                    // the landscape tab bar's inset there and squeezed every row by that much.
                    .ignoresSafeArea(.container, edges: .trailing)
                    .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.top } action: { listTopInset = $0 }
            }
            .containerRelativeFrame(.horizontal) { width, _ in
                min(
                    max(width * DesignTokens.Layout.listPaneWidthRatio, DesignTokens.Layout.listPaneMinWidth),
                    DesignTokens.Layout.listPaneMaxWidth
                )
            }
            .background {
                Text(verbatim: " ")
                    .font(PulpeTypography.pageTitle)
                    .hidden()
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { titleLineHeight = $0 }
            }

            Divider()
                .ignoresSafeArea()

            NavigationStack(path: $path) {
                detail
                    .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.top } action: { detailTopInset = $0 }
                    .keepsTopInsetWhileScrolling()
            }
        }
    }
}

/// Where the list's large title sits against the bar of the page beside it.
enum ListPaneTitle {
    /// How far the title comes down to be centred on the bar's buttons. Held sideways, the list
    /// starts at the very top of the window; upright, its title is already under the bar.
    static func drop(listTopInset: CGFloat, detailTopInset: CGFloat, lineHeight: CGFloat) -> CGFloat {
        let bar = detailTopInset - DesignTokens.HomePane.barHeight + DesignTokens.HomePane.titleHeight / 2
        let title = listTopInset + DesignTokens.Spacing.sm + lineHeight / 2
        return max(0, bar - title)
    }
}

/// What stands beside a list that has no page to open: the coming page's skeleton while the list
/// loads, bare paper when it is empty or could not load.
struct DetailPlaceholder<Skeleton: View>: View {
    let isLoading: Bool
    @ViewBuilder let skeleton: Skeleton

    var body: some View {
        if isLoading {
            skeleton.pulpeBackground()
        } else {
            Color.appBackground.ignoresSafeArea()
        }
    }
}
