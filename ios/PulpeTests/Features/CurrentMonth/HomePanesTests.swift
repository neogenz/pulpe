import Foundation
@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// The accueil's left pane on the open iPhone Duo.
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
        })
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

    private static func scrollView(in view: UIView) -> UIScrollView? {
        (view as? UIScrollView) ?? view.subviews.lazy.compactMap(scrollView).first
    }

    /// The board that set the rule had « aujourd'hui » written over « 31 déc. ».
    @Test(arguments: [(150, 30), (214, 30), (240, 83)])
    func todayNote_neverTouchesTheEndDate(height: CGFloat, dateBottom: CGFloat) throws {
        let plot = CGSize(width: 418, height: height)
        let dateLine = DesignTokens.HomeChart.dateLine
        for day in 16 ... 30 {
            for balance in stride(from: -800, through: 5_000, by: 200) {
                let trajectory = Self.trajectory(day: day, balance: Decimal(balance))
                let domain = HomeHeroCard.chartYDomain(for: trajectory)
                let current = try #require(trajectory.real.last)
                let note = HomeHeroCard.todayNote(
                    for: current, in: domain, today: day, totalDays: 31,
                    lateRoomRatio: HomeHeroCard.todayNoteLateRoomRatio(height: height, dateBottomInset: dateBottom)
                )
                let points = (trajectory.real + HomeHeroCard.projection(for: trajectory)).map { point in
                    let share = (domain.upperBound - HomeHeroCard.decimalValue(point.balance))
                        / (domain.upperBound - domain.lowerBound)
                    return CGPoint(x: plot.width * CGFloat(point.day) / 31, y: height * CGFloat(share))
                }
                let dot = height - points[trajectory.real.count - 1].y
                let endDateBottom = dateBottom + HomeHeroCard.endDateLift(
                    size: CGSize(width: 56, height: dateLine), plot: plot, strokes: points, bottomInset: dateBottom
                )
                let isUnder = note == .belowLate
                let lift = isUnder ? 0 : HomeHeroCard.todayNoteLift(
                    for: trajectory, plot: plot, dateBottomInset: dateBottom
                )
                let noteBottom = isUnder
                    ? dot - DesignTokens.HomeChart.todayNoteBelowLate.height - dateLine
                    : dot - DesignTokens.HomeChart.todayNoteLate.height + lift
                let isBeside = isUnder && points[trajectory.real.count - 1].x < plot.width - 72
                #expect(
                    isBeside || noteBottom >= endDateBottom + dateLine || noteBottom + dateLine <= endDateBottom,
                    "day \(day), \(balance), \(note), dot \(dot), date \(endDateBottom), words \(noteBottom)"
                )
            }
        }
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

    private static func trajectory(day: Int, balance: Decimal) -> BudgetFormulas.BalanceTrajectory {
        BudgetFormulas.BalanceTrajectory(
            landing: [.init(day: 0, balance: 1_500), .init(day: day, balance: balance - 500)],
            plannedAvailable: 5_000,
            real: [.init(day: 0, balance: 5_000), .init(day: day, balance: balance)],
            driftDate: nil,
            plannedOutflows: 3_500,
            today: day,
            totalDays: 31
        )
    }
}
