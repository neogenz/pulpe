import Foundation

/// Derived progression of a savings goal (PUL-8, `GET /savings-goals/:id/progress`).
///
/// The backend computes **every** figure — the confirmed balance, the planned
/// balance projection, the achievement %, the plan verdict, and the
/// dérived states D1 (`isOverdue`) / D2 (`suggestCompletion`). The client renders,
/// it never recomputes (see `docs/SAVINGS.md` §4).
///
/// Only the fields a screen reads are declared; the response carries more.
/// Foundation only, because `Domain/Models` is globbed into the `PulpeWidget` target.
/// `targetDate` stays a `String` for the same reason `SavingsGoal.targetDate` does
/// (bare `YYYY-MM-DD`, not a datetime).
struct SavingsGoalProgress: Decodable, Sendable, Equatable {
    var startDate: String?
    let targetAmount: Decimal?
    let targetDate: String?

    /// Stock + toutes les prévisions connues jusqu'à l'échéance éventuelle.
    let plannedProjection: Decimal
    /// Checked-only realised total — the money actually pointé.
    let confirmed: Decimal
    /// Stock already saved before tracking started (PUL-293), already folded
    /// into `confirmed`.
    let initialAmount: Decimal
    /// 0…100, computed on `confirmed`, never on what was planned.
    let achievementPercent: Int?

    /// Can be ≤ 0 once the échéance is reached/passed (current month inclusive).
    let monthsRemaining: Int?
    let isOverdue: Bool

    let pace: Decimal
    let confirmedPace: Decimal
    /// Per-month amount needed to hit the target — `nil` when overdue.
    let required: Decimal?
    /// Confirmed balance + remaining planned contributions through the deadline.
    let projected: Decimal?
    /// D2 — the backend suggests marking COMPLETED; it never auto-flips.
    let suggestCompletion: Bool?
    let linkedLineCount: Int

    /// Monthly plan timeline (docs/SAVINGS.md §10.2), ancrage → cible inclusive.
    /// Empty when the goal has no linked line.
    let months: [SavingsGoalPlanMonth]
    /// Attainment period at the confirmed pace, or `nil` (PAUSED / no pace /
    /// degenerate horizon). PayDay-aware `{month, year}` — format via the period.
    var estimatedCompletion: BudgetPeriod?

    /// `targetDate` parsed for display, or `nil` on a malformed value.
    var targetDateValue: Date? {
        targetDate.flatMap { SavingsGoalDateFormatter.parse($0) }
    }

    var startDateValue: Date? {
        startDate.flatMap { SavingsGoalDateFormatter.parse($0) }
    }

    /// Progress fraction (0…1) of the confirmed layer, derived from the
    /// server-computed `achievementPercent` so the bar and the % never diverge.
    var confirmedFraction: Double? {
        achievementPercent.map { Double($0) / 100 }
    }

    /// The one projection the UI shows: deadline-aware when the server computed
    /// it, the timeline's own end-of-month balance otherwise. Miroir web
    /// `displayedProjection` (`savings-goal-detail-page.ts`) — both clients name
    /// a single figure, so the bar, the sentence and the verdict can never quote
    /// three different ones.
    ///
    /// `projected` is nil without a target amount or a deadline, and both are
    /// optional at creation — a goal with neither is a supported path, not an
    /// edge case. The last `projectedCumulative` closes the same curve the chart
    /// draws; `plannedProjection` only closes a payload that predates the field,
    /// and it sums contributions without ever subtracting a withdrawal, so on
    /// its own it made the sentence quote more than the curve ever reached.
    var displayedProjection: Decimal {
        projected ?? months.last?.projectedCumulative ?? plannedProjection
    }

    /// No pace verdict before the first plan month has closed: a fresh goal has
    /// nothing to be judged on yet. Closed = server-locked (strictly-past cycle
    /// or everything pointé — same signal the timeline dims rows on).
    var hasClosedPlanMonth: Bool {
        months.contains { $0.isContributionEligible && $0.isLocked }
    }

    /// The month « échéance » is written on. The server's list runs past it when a withdrawal is planned later.
    var deadlineMonthId: Int? {
        targetDate == nil ? nil : months.last(where: \.isContributionEligible)?.id
    }
}
