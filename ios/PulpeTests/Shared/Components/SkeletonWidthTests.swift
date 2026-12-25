@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// A placeholder wider than its pane is not clipped evenly: the scroll view slides it under the
/// leading edge, and the page looks cut off until the data lands.
@MainActor
struct SkeletonWidthTests {
    enum Screen: CaseIterable {
        case home, budgets, month, goals, goal, models, model, netWorth, asset

        @ViewBuilder @MainActor var skeleton: some View {
            switch self {
            case .home: CurrentMonthSkeletonView()
            case .budgets: BudgetListSkeletonView()
            case .month: BudgetDetailsSkeletonView()
            case .goals: SavingsGoalsListSkeletonView()
            case .goal: SavingsGoalDetailSkeletonView()
            case .models: TemplateListSkeletonView()
            case .model: TemplateDetailsSkeletonView()
            case .netWorth: NetWorthSkeletonView()
            case .asset: AssetDetailSkeletonView()
            }
        }
    }

    /// 312pt is the list pane of the open iPhone Duo, 375pt the narrowest iPhone.
    @Test(arguments: Screen.allCases, [312, 375])
    func skeleton_staysInsideItsPane(screen: Screen, width: CGFloat) throws {
        let scroll = try #require(Self.scrollView(showing: screen.skeleton, width: width))
        #expect(scroll.contentSize.width == width)
    }

    /// On the open Duo the list's stack inherits the tab bar's inset: 84 of its 312pt are first
    /// refused to the list, and what does not fit in the rest slides past the leading edge.
    @Test(arguments: [Screen.budgets, .goals, .models])
    func skeleton_staysInsideTheListPane_underTheTabBarInset(screen: Screen) throws {
        let panes = ListBesideDetail(path: .constant(NavigationPath())) { screen.skeleton } detail: { Color.clear }
        let scroll = try #require(Self.scrollView(showing: panes, width: 951, tabBarInset: 84))
        let frame = scroll.convert(scroll.bounds, to: nil)
        #expect(frame.minX == 0)
        #expect(frame.width == 312)
        #expect(scroll.contentSize.width == 312)
    }

    private static func scrollView(showing view: some View, width: CGFloat, tabBarInset: CGFloat = 0) -> UIScrollView? {
        let host = UIHostingController(rootView: view)
        host.additionalSafeAreaInsets.right = tabBarInset
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: width, height: 669))
        window.rootViewController = host
        window.isHidden = false
        defer { window.isHidden = true }
        window.layoutIfNeeded()
        if tabBarInset > 0 { firstNavigation(in: host)?.additionalSafeAreaInsets.right = tabBarInset }
        window.layoutIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.1))
        return firstScrollView(in: host.view)
    }

    private static func firstNavigation(in controller: UIViewController) -> UINavigationController? {
        (controller as? UINavigationController) ?? controller.children.lazy.compactMap(firstNavigation).first
    }

    private static func firstScrollView(in view: UIView) -> UIScrollView? {
        (view as? UIScrollView) ?? view.subviews.lazy.compactMap(firstScrollView).first
    }
}
