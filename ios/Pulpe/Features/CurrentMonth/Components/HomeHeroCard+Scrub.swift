import Charts
import SwiftUI

// MARK: - Scrub

extension HomeHeroCard {
    /// What the plot knows about one day: what the plan expected, what was really left
    /// (up to today), where the estimate passes (after today).
    struct ScrubReading {
        let day: Int
        let date: Date?
        let real: Decimal?
        let plan: Decimal
        let estimate: Decimal?
    }

    /// The reading under the finger. Plan and estimate are straight lines, so they are
    /// interpolated; the real stroke is read point by point.
    static func scrubReading(
        at rawDay: Int,
        in trajectory: BudgetFormulas.BalanceTrajectory
    ) -> ScrubReading {
        let day = min(max(rawDay, 0), trajectory.totalDays)
        let plan = interpolate(plan(for: trajectory), at: day)
        let real = trajectory.real.first { $0.day == day }?.balance
        let estimate = day > trajectory.today ? interpolate(projection(for: trajectory), at: day) : nil
        // Day 1 is pay day: the chart's day 0 has no date of its own and reads as pay day too.
        let date = trajectory.periodStart.flatMap {
            Calendar.current.date(byAdding: .day, value: max(day - 1, 0), to: $0)
        }
        return ScrubReading(day: day, date: date, real: real, plan: plan, estimate: estimate)
    }

    /// The eyebrow while scrubbing: « Réel le 12 août · Prévu 7’400 CHF », or « Estimé le
    /// 20 août · … » once the day is still to come. The figure under it is the reading.
    static func scrubEyebrow(
        _ reading: ScrubReading,
        currency: SupportedCurrency,
        amountsHidden: Bool = false
    ) -> String {
        let day = reading.date.map { Formatters.dayMonthLabel(for: $0) } ?? ""
        let lead = reading.real != nil
            ? AppLocale.string("Réel le \(day)")
            : AppLocale.string("Estimé le \(day)")
        if amountsHidden { return lead }
        return AppLocale.string("\(lead) · Prévu \(reading.plan.asCurrency(currency))")
    }

    /// What the hero prints while scrubbing: the real stroke's reading, else the estimate's.
    static func scrubFigure(_ reading: ScrubReading) -> Decimal {
        reading.real ?? reading.estimate ?? reading.plan
    }

    /// A short hold, then the finger drives the rule. The page keeps its vertical scroll.
    func scrubOverlay(proxy: ChartProxy) -> some View {
        GeometryReader { geometry in
            Rectangle()
                .fill(.clear)
                .contentShape(Rectangle())
                .gesture(
                    HoldToReadGesture(minimumDuration: DesignTokens.Chart.scrubHoldDuration) { location in
                        guard let frame = proxy.plotFrame else { return }
                        let x = location.x - geometry[frame].origin.x
                        // A drag fires many times per day column; only a new day is
                        // worth a body pass and a tick.
                        guard let day: Int = proxy.value(atX: x), day != scrubDay else { return }
                        scrubDay = day
                    } onEnd: {
                        scrubDay = nil
                    }
                )
                // Left mid-read for another tab, the plot must not come back still reading.
                .onDisappear { scrubDay = nil }
        }
    }

    private static func interpolate(
        _ points: [BudgetFormulas.BalanceTrajectory.Point],
        at day: Int
    ) -> Decimal {
        guard let first = points.first, let last = points.last else { return 0 }
        guard last.day > first.day else { return last.balance }
        let ratio = Decimal(min(max(day, first.day), last.day) - first.day) / Decimal(last.day - first.day)
        return (first.balance + (last.balance - first.balance) * ratio).rounded(2)
    }
}
