import Charts
import SwiftUI

extension HomeHeroCard {
    /// Where « aujourd'hui » is written. Up and to the right of the dot (V2 `Main`), unless the
    /// dot sits near the top of the plot, where there is no room: then under it, to its left so
    /// the dotted stroke leaving to the right never crosses it, or to its right on day 1, where
    /// the dot is on the plot's leading edge (V2 `Accueil-debut`). The second half of the period
    /// leaves no room to the right: the words go under a dot still high, else over it, inside the
    /// trailing edge.
    enum TodayNote: Equatable {
        case above, aboveLate, belowLeft, belowLate, belowRight

        var position: AnnotationPosition {
            switch self {
            case .above, .aboveLate: .topTrailing
            case .belowLeft, .belowLate: .bottomLeading
            case .belowRight: .bottomTrailing
            }
        }

        var alignment: Alignment {
            switch self {
            case .above, .aboveLate: .bottomLeading
            case .belowLeft, .belowLate: .topTrailing
            case .belowRight: .topLeading
            }
        }

        /// Inside the note, so the chart counts it when it keeps the words on screen: an offset is not.
        var insets: EdgeInsets {
            let edge = DesignTokens.HomeChart.dateInset
            return switch self {
            case .above, .belowRight: EdgeInsets()
            case .aboveLate: EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: edge)
            case .belowLeft, .belowLate:
                EdgeInsets(top: 0, leading: edge, bottom: 0, trailing: DesignTokens.HomeChart.todayNoteBelow.width)
            }
        }

        var offset: CGSize {
            switch self {
            case .above: DesignTokens.HomeChart.todayNoteAbove
            case .aboveLate: DesignTokens.HomeChart.todayNoteLate
            case .belowLeft: CGSize(width: 0, height: DesignTokens.HomeChart.todayNoteBelow.height)
            case .belowLate: DesignTokens.HomeChart.todayNoteBelowLate
            case .belowRight: DesignTokens.HomeChart.todayNoteBelow
            }
        }
    }

    static func todayNote(
        for point: BudgetFormulas.BalanceTrajectory.Point,
        in domain: ClosedRange<Double>,
        today: Int,
        totalDays: Int,
        lateRoomRatio: Double = DesignTokens.HomeChart.todayNoteLateRoomRatio
    ) -> TodayNote {
        let isLate = Double(today) > Double(totalDays) * DesignTokens.HomeChart.todayNoteLateRatio
        let roomRatio = isLate ? lateRoomRatio : DesignTokens.HomeChart.todayNoteRoomRatio
        guard writesTodayBelow(point, in: domain, roomRatio: roomRatio) else { return isLate ? .aboveLate : .above }
        guard !isLate else { return .belowLate }
        return today > 1 ? .belowLeft : .belowRight
    }

    /// The dot sits in the top share of the plot, with no room above it for the note, or late
    /// in the period with room under it.
    static func writesTodayBelow(
        _ point: BudgetFormulas.BalanceTrajectory.Point,
        in domain: ClosedRange<Double>,
        roomRatio: Double
    ) -> Bool {
        let fromTop = (domain.upperBound - decimalValue(point.balance)) / (domain.upperBound - domain.lowerBound)
        return fromTop < roomRatio
    }

    /// Late in the period, how far down the dot may be with « aujourd'hui » still written under
    /// it, over an end date that sits `dateBottomInset` above the bottom.
    static func todayNoteLateRoomRatio(height: CGFloat, dateBottomInset: CGFloat) -> Double {
        let under = dateBottomInset + DesignTokens.HomeChart.dateLine * 2 + DesignTokens.HomeChart.dateGap * 2
        return min(DesignTokens.HomeChart.todayNoteLateRoomRatio, Double(1 - under / height))
    }

    /// In the open Duo's pane the end date sits higher, over the home indicator: how much further
    /// up « aujourd'hui » goes over a low dot so the two never touch.
    static func todayNoteLift(
        for trajectory: BudgetFormulas.BalanceTrajectory, plot: CGSize, dateBottomInset: CGFloat
    ) -> CGFloat {
        let domain = chartYDomain(for: trajectory)
        let strokes = (trajectory.real + projection(for: trajectory)).map { point in
            let fromTop = (domain.upperBound - decimalValue(point.balance)) / (domain.upperBound - domain.lowerBound)
            return CGPoint(
                x: plot.width * CGFloat(point.day) / CGFloat(trajectory.totalDays), y: plot.height * CGFloat(fromTop)
            )
        }
        guard !trajectory.real.isEmpty else { return 0 }
        let line = DesignTokens.HomeChart.dateLine
        let gap = DesignTokens.HomeChart.dateGap
        let dateBottom = dateBottomInset + endDateLift(
            size: CGSize(width: DesignTokens.HomeChart.dateMaxWidth, height: line),
            plot: plot, strokes: strokes, bottomInset: dateBottomInset
        )
        let dot = plot.height - strokes[trajectory.real.count - 1].y
        let noteBottom = dot - DesignTokens.HomeChart.todayNoteLate.height
        // Lifted over a steep last stroke, the date already clears the words from above.
        guard dateBottom < noteBottom + line + gap else { return 0 }
        return max(0, dateBottom + line + gap - noteBottom)
    }
}
