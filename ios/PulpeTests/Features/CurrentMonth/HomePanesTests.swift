import Foundation
@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// The left pane on the open iPhone Duo: the accueil's own, and the top inset it shares with the list pages.
@MainActor
struct HomePanesTests {
    private static func pane(height: CGFloat, top: CGFloat = 82, bottom: CGFloat = 21) -> HomeHeroPane {
        HomeHeroPane(width: 418, height: height, insets: EdgeInsets(top: top, leading: 0, bottom: bottom, trailing: 84))
    }

    @Test(arguments: [(669, 214), (440, 150), (951, 240)])
    func curve_takesAThirdOfTheWindow_withinBounds(height: CGFloat, expected: CGFloat) {
        #expect(Self.pane(height: height).chartHeight.rounded() == expected)
    }

    @Test func dates_clearTheHomeIndicatorAndATabBarAtTheBottom() {
        #expect(Self.pane(height: 669).dateBottomInset == 30)
        #expect(Self.pane(height: 951, bottom: 83).dateBottomInset == 83)
    }

    /// The screen's own bottom, under the home indicator, whether or not the text fits.
    @Test(arguments: [669, 440], [false, true])
    func curve_touchesTheBottomOfTheScreen(height: CGFloat, isTextTall: Bool) {
        var bottom: CGFloat?
        let host = UIHostingController(rootView: HomePanes { pane in
            HomeHeroPaneColumn(pane: pane) {
                Text("Décembre")
            } figures: {
                Color.clear.frame(height: isTextTall ? height : 100)
            } chart: { chartHeight in
                Color.clear.frame(height: chartHeight)
                    .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).maxY } action: { bottom = $0 }
            }
        } details: {
            Color.clear
        }.pulpeRootBottomInset())
        host.additionalSafeAreaInsets = UIEdgeInsets(top: 82, left: 0, bottom: 21, right: 84)
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 951, height: height))
        window.rootViewController = host
        window.isHidden = false
        defer { window.isHidden = true }
        window.layoutIfNeeded()
        if isTextTall, let scroll = Self.scrollView(in: host.view) {
            let end = scroll.contentSize.height + scroll.adjustedContentInset.bottom
            scroll.contentOffset.y = end - scroll.bounds.height
        }
        RunLoop.main.run(until: Date().addingTimeInterval(0.1))
        #expect(bottom?.rounded() == height)
    }

    /// The left pane's title is placed from the page's top inset, on the accueil as beside a list.
    /// Only the setting is read: no bar steps aside in a window that nobody scrolls.
    @available(iOS 27.0, *)
    @Test func topInset_staysWhenTheBarStepsAside() {
        let accueil = NavigationStack { HomePanes { _ in Color.clear } details: { Color.clear } }
        let list = ListBesideDetail(path: .constant(NavigationPath())) { Color.clear } detail: { Color.clear }
        for (name, page) in [("accueil", AnyView(accueil)), ("list", AnyView(list))] {
            let host = UIHostingController(rootView: page)
            let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 951, height: 669))
            window.rootViewController = host
            window.isHidden = false
            defer { window.isHidden = true }
            window.layoutIfNeeded()
            RunLoop.main.run(until: Date().addingTimeInterval(0.1))
            let keepsInset = Self.navigationItems(in: host)
                .contains { $0.navigationBarMinimization.safeAreaAdjustment == .disabled }
            #expect(keepsInset, "\(name)")
        }
    }

    private static func navigationItems(in controller: UIViewController) -> [UINavigationItem] {
        let own = (controller as? UINavigationController)?.topViewController.map { [$0.navigationItem] } ?? []
        return own + controller.children.flatMap(navigationItems)
    }

    private static func scrollView(in view: UIView) -> UIScrollView? {
        (view as? UIScrollView) ?? view.subviews.lazy.compactMap(scrollView).first
    }

    @Test func balancedLines_evenOutTheLinesWithoutAddingOne() {
        let sentence = Text("Depuis le 1er décembre, il te reste plus que prévu.").font(PulpeTypography.verdictSentence)
        func size(_ view: some View) -> CGSize {
            UIHostingController(rootView: view.fixedSize(horizontal: false, vertical: true))
                .sizeThatFits(in: CGSize(width: 370, height: 1_000))
        }
        let plain = size(sentence)
        let balanced = size(BalancedLines { sentence })
        #expect(balanced.height == plain.height)
        #expect(balanced.width < plain.width - 20)
    }
}
