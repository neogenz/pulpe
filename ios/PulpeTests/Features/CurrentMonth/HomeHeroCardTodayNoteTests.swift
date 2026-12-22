import CoreGraphics
import Foundation
@testable import Pulpe
import Testing

/// « aujourd'hui » and the two dates share the plot's bottom: never one over the other.
@MainActor
struct HomeHeroCardTodayNoteTests {
    /// An iPhone, then the open Duo's pane: low, held sideways, upright over its tab bar.
    nonisolated struct Plot {
        let width: CGFloat
        let height: CGFloat
        let dateBottom: CGFloat
        /// A sideways notch pushes the start date in.
        var notch: CGFloat = 0
    }

    nonisolated private static let plots = [
        Plot(width: 393, height: 150, dateBottom: 8), Plot(width: 418, height: 150, dateBottom: 30),
        Plot(width: 418, height: 214, dateBottom: 30), Plot(width: 418, height: 240, dateBottom: 83),
    ]
    /// The open Duo turned the other way, its notch over the start date.
    nonisolated private static let notched = [
        Plot(width: 418, height: 150, dateBottom: 30, notch: 62),
        Plot(width: 418, height: 214, dateBottom: 30, notch: 62),
    ]
    /// « 31 déc. » and « 1er déc. » at the default text size.
    private static let end = CGSize(width: 45, height: 16)
    private static let start = CGSize(width: 48, height: 16)
    private static let line = DesignTokens.HomeChart.dateLine
    private static let standoff = DesignTokens.HomeChart.todayNoteStandoff

    /// The board that set the rule had « aujourd'hui » written over « 31 déc. ».
    @Test(arguments: plots)
    func lateNote_neverTouchesTheEndDate(plot: Plot) throws {
        for day in 16 ... 30 {
            for balance in stride(from: -800, through: 5_000, by: 200) {
                try Self.expectNoteClearsTheEndDate([(day, balance)], in: plot)
            }
        }
    }

    /// Read day by day, the stroke falls inside the date's own width.
    @Test(arguments: plots)
    func lateNote_clearsTheEndDate_whenTheLastDaysFall(plot: Plot) throws {
        for day in 27 ... 30 {
            for fall in stride(from: 200, through: 4_000, by: 200) {
                for left in stride(from: 0, through: 1_600, by: 200) {
                    let before = min(left + fall, 5_000)
                    let steps = (18 ..< 26).map { ($0, before) } + (26 ..< day).map { ($0, left + fall / 2) }
                    try Self.expectNoteClearsTheEndDate(steps + [(day, left)], in: plot)
                }
            }
        }
    }

    /// The stroke lands under the date's own line, behind the tab bar: the date stays over it.
    @Test func endDate_neverSinksBelowItsRestingPlace() {
        let lift = HomeHeroCard.endDateLift(
            size: Self.end, plot: CGSize(width: 418, height: 240),
            strokes: [CGPoint(x: 300, y: 200), CGPoint(x: 418, y: 238)], bottomInset: 83
        )
        #expect(lift == 0)
    }

    @Test(arguments: plots + notched)
    func earlyNote_neverTouchesTheStartDate(plot: Plot) throws {
        for day in 1 ... 9 {
            for balance in stride(from: -800, through: 5_000, by: 100) {
                // The plan's own big payment, made early: the pace stays flat and the dot low.
                let drawing = try Self.drawing([(day, balance)], opening: balance - 500, in: plot)
                guard drawing.note == .above else { continue }
                let isBeside = drawing.points[1].x + drawing.note.offset.width
                    >= plot.notch + DesignTokens.HomeChart.dateInset + Self.start.width
                let bottom = drawing.dot + Self.standoff - drawing.note.offset.height + drawing.lift
                #expect(
                    isBeside || bottom >= plot.dateBottom + Self.start.height || bottom + Self.line <= plot.dateBottom,
                    "day \(day), \(balance), dot \(drawing.dot), words \(bottom)"
                )
            }
        }
        // Past the date's own width, the words stay where the board has them.
        #expect(try Self.drawing([(12, 1_600)], in: plot).lift == 0)
    }

    // MARK: - The plot, measured up from its bottom

    private struct Drawing {
        let note: HomeHeroCard.TodayNote
        let lift: CGFloat
        /// Down from the top, as the chart draws them.
        let points: [CGPoint]
        let dot: CGFloat
    }

    private static func expectNoteClearsTheEndDate(_ steps: [(Int, Int)], in plot: Plot) throws {
        let drawing = try drawing(steps, in: plot)
        let isUnder = drawing.note == .belowLate
        let dateBottom = plot.dateBottom + HomeHeroCard.endDateLift(
            size: end, plot: CGSize(width: plot.width, height: plot.height),
            strokes: drawing.points, bottomInset: plot.dateBottom
        )
        let bottom = isUnder
            ? drawing.dot - standoff - DesignTokens.HomeChart.todayNoteBelowLate.height - line
            : drawing.dot + standoff - DesignTokens.HomeChart.todayNoteLate.height + drawing.lift
        let isBeside = isUnder && drawing.points[steps.count].x < plot.width - 72
        #expect(
            isBeside || bottom >= dateBottom + end.height || bottom + line <= dateBottom,
            "\(steps), \(drawing.note), dot \(drawing.dot), date \(dateBottom), words \(bottom)"
        )
    }

    /// 5'000 on pay day, then each step's balance; `opening`, where the plan lands the month.
    private static func drawing(_ steps: [(Int, Int)], opening: Int = 1_500, in plot: Plot) throws -> Drawing {
        let current = try #require(steps.last)
        let real = [BudgetFormulas.BalanceTrajectory.Point(day: 0, balance: 5_000)]
            + steps.map { .init(day: $0.0, balance: Decimal($0.1)) }
        let trajectory = BudgetFormulas.BalanceTrajectory(
            landing: [
                .init(day: 0, balance: Decimal(opening)), .init(day: current.0, balance: Decimal(current.1 - 500)),
            ],
            plannedAvailable: 5_000, real: real, driftDate: nil, plannedOutflows: 3_500,
            today: current.0, totalDays: 31
        )
        let domain = HomeHeroCard.chartYDomain(for: trajectory)
        let note = HomeHeroCard.todayNote(
            for: try #require(real.last), in: domain, today: current.0, totalDays: 31,
            lateRoomRatio: HomeHeroCard.todayNoteLateRoomRatio(height: plot.height, dateBottomInset: plot.dateBottom)
        )
        let points = (real + HomeHeroCard.projection(for: trajectory)).map { point in
            let share = (domain.upperBound - HomeHeroCard.decimalValue(point.balance))
                / (domain.upperBound - domain.lowerBound)
            return CGPoint(x: plot.width * CGFloat(point.day) / 31, y: plot.height * CGFloat(share))
        }
        let lift = HomeHeroCard.todayNoteLift(note, for: trajectory, over: HomeHeroCard.PeriodDates(
            plot: CGSize(width: plot.width, height: plot.height), leadingInset: plot.notch,
            bottomInset: plot.dateBottom, start: start, end: end
        ))
        return Drawing(note: note, lift: lift, points: points, dot: plot.height - points[real.count - 1].y)
    }
}
