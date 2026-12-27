import SwiftUI

/// The open iPhone Duo's accueil: the month holds still on the left while the lists are worked
/// through on the right. Shared by the page and its skeleton, so nothing moves when data lands.
struct HomePanes<Hero: View, Details: View>: View {
    @ViewBuilder let hero: (HomeHeroPane) -> Hero
    @ViewBuilder let details: Details

    /// Measured apart from the insets: with a sheet's keyboard open they count the keyboard,
    /// which the page itself ignores.
    @State private var windowHeight: CGFloat?

    var body: some View {
        // Shares of the space offered, read before anything inside is laid out: a chart or a
        // card asking for more room can never widen a pane (#704), and they follow a resize.
        GeometryReader { geometry in
            let insets = Self.insets(of: geometry, windowHeight: windowHeight)
            let heroWidth = max(
                geometry.size.width * DesignTokens.Layout.heroPaneWidthRatio,
                DesignTokens.Layout.heroPaneMinWidth
            )
            HStack(spacing: DesignTokens.Spacing.none) {
                hero(HomeHeroPane(
                    width: heroWidth, height: geometry.size.height + insets.top + insets.bottom, insets: insets
                ))
                    .frame(width: heroWidth)
                    .frame(maxHeight: .infinity)
                    // Every inset, not the container's alone: with a sheet's keyboard open, the home
                    // indicator's room counts as the keyboard's.
                    .ignoresSafeArea(edges: .vertical)

                Divider()
                    .ignoresSafeArea()

                details
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .background {
            Color.clear
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { windowHeight = $0 }
                .ignoresSafeArea()
        }
        .keepsTopInsetWhileScrolling()
    }

    private static func insets(of geometry: GeometryProxy, windowHeight: CGFloat?) -> EdgeInsets {
        var insets = geometry.safeAreaInsets
        if let windowHeight {
            insets.bottom = max(windowHeight - geometry.size.height - insets.top, 0)
        }
        return insets
    }
}

/// The left pane, over the whole height of the window: the title sits level with the bar's
/// buttons and the curve touches the bottom of the screen.
struct HomeHeroPane: Equatable {
    let width: CGFloat
    let height: CGFloat
    let insets: EdgeInsets

    var chartHeight: CGFloat {
        min(
            max(height * DesignTokens.HomePane.chartHeightRatio, DesignTokens.HomeChart.height),
            DesignTokens.HomePane.chartMaxHeight
        )
    }

    /// The two dates stay above the home indicator, and above the tab bar where it is at the bottom.
    var dateBottomInset: CGFloat { max(DesignTokens.HomePane.dateBottomInset, insets.bottom) }

    /// Room over the title, which is level with the bar's buttons.
    var titleTopInset: CGFloat { max(insets.top - DesignTokens.HomePane.barHeight, 0) }

    /// What the title leaves to the block and the curve.
    var columnHeight: CGFloat { height - titleTopInset - DesignTokens.HomePane.barHeight }
}

/// The left pane's column: title, block centred in what is left, curve. Too tall for the pane
/// (very large text, an iPhone held sideways), it scrolls under the title, the curve at its smallest.
struct HomeHeroPaneColumn<Title: View, Figures: View, Chart: View>: View {
    let pane: HomeHeroPane
    @ViewBuilder let title: Title
    @ViewBuilder let figures: Figures
    /// Nothing when the month has no curve: the block then centres on the whole height.
    @ViewBuilder let chart: (CGFloat) -> Chart

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            title
                .dynamicTypeSize(...DesignTokens.HomePane.largestTitle)
                .frame(height: DesignTokens.HomePane.titleHeight)
                .frame(height: DesignTokens.HomePane.barHeight, alignment: .top)
                .padding(.top, pane.titleTopInset)
            ViewThatFits(in: .vertical) {
                column(chartHeight: pane.chartHeight)
                    .frame(maxHeight: .infinity)
                ScrollView {
                    column(chartHeight: DesignTokens.HomeChart.height)
                        .frame(minHeight: pane.columnHeight)
                }
                .scrollBounceBehavior(.basedOnSize)
                // The curve ends the pane: the tab's room for the floating button would show under it.
                .contentMargins(.bottom, 0, for: .scrollContent)
            }
        }
    }

    private func column(chartHeight: CGFloat) -> some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            Spacer(minLength: DesignTokens.Spacing.lg)
            figures
            Spacer(minLength: DesignTokens.Spacing.lg)
            chart(chartHeight)
        }
        .frame(maxWidth: .infinity)
    }
}

/// Breaks a sentence into lines of like length: the narrowest width that adds no line.
struct BalancedLines: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache _: inout ()) -> CGSize {
        guard let text = subviews.first else { return .zero }
        let widest = text.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil))
        var narrow: CGFloat = 0
        var wide = widest.width
        while wide - narrow > 1 {
            let middle = (narrow + wide) / 2
            let size = text.sizeThatFits(ProposedViewSize(width: middle, height: nil))
            // A word wider than the line overflows or breaks: narrower would cut it.
            if size.height > widest.height || size.width > middle { narrow = middle } else { wide = middle }
        }
        return CGSize(width: wide.rounded(.up), height: widest.height)
    }

    func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout ()) {
        subviews.first?.place(at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: nil))
    }
}
