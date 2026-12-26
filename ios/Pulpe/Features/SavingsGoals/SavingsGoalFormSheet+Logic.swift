import Foundation

/// Pure rules of the goal form: date ranges, PATCH diffing, submit gates.
extension SavingsGoalFormSheet {
    nonisolated static func targetDateRange(
        goal: SavingsGoal?,
        now: Date,
        calendar: Calendar
    ) -> ClosedRange<Date> {
        let today = calendar.startOfDay(for: now)
        let monthComponents = calendar.dateComponents([.year, .month], from: today)
        let currentMonth = calendar.date(from: monthComponents) ?? today
        let lastPeriodStart = calendar.date(byAdding: .month, value: 119, to: currentMonth) ?? currentMonth
        let nextPeriodStart = calendar.date(byAdding: .month, value: 1, to: lastPeriodStart) ?? lastPeriodStart
        let planningMaximum = calendar.date(byAdding: .day, value: -1, to: nextPeriodStart) ?? lastPeriodStart
        let existingTarget = goal?.targetDate.flatMap {
            SavingsGoalDateFormatter.parse($0, timeZone: calendar.timeZone)
        }

        return min(today, existingTarget ?? today)...max(planningMaximum, existingTarget ?? planningMaximum)
    }

    nonisolated static func targetDateUpdate(
        for date: Date,
        isEnabled: Bool = true,
        original goal: SavingsGoal,
        timeZone: TimeZone = .autoupdatingCurrent
    ) -> String?? {
        let value = isEnabled
            ? SavingsGoalDateFormatter.string(from: date, timeZone: timeZone)
            : nil
        return value == goal.targetDate ? nil : .some(value)
    }

    nonisolated static func startDateUpdate(
        for date: Date,
        isEnabled: Bool,
        original goal: SavingsGoal,
        timeZone: TimeZone = .autoupdatingCurrent
    ) -> String?? {
        let value = isEnabled
            ? SavingsGoalDateFormatter.string(from: date, timeZone: timeZone)
            : nil
        return value == goal.startDate ? nil : .some(value)
    }

    nonisolated static func targetAmountUpdate(
        for value: Decimal?,
        original goal: SavingsGoal
    ) -> Decimal?? {
        value == goal.targetAmount ? nil : .some(value)
    }

    /// Diffs the edited initial amount against the goal's current one (both
    /// normalized to 0 for `nil`) so an untouched field omits the PATCH key
    /// (unchanged) while a cleared field sends explicit `0` (erasure).
    nonisolated static func initialAmountUpdate(for value: Decimal?, original goal: SavingsGoal) -> Decimal? {
        let normalized = value ?? 0
        return normalized == (goal.initialAmount ?? 0) ? nil : normalized
    }

    // Kept explicit so a deadline reconciliation reuses the complete form PATCH.
    // swiftlint:disable:next function_parameter_count
    nonisolated static func editPayload(
        name: String,
        targetAmount: Decimal?,
        initialAmount: Decimal?,
        startDate: Date,
        hasStartDate: Bool,
        targetDate: Date,
        hasTargetDate: Bool,
        original goal: SavingsGoal
    ) -> SavingsGoalUpdate {
        SavingsGoalUpdate(
            name: name.trimmingCharacters(in: .whitespaces),
            targetAmount: targetAmountUpdate(for: targetAmount, original: goal),
            targetDate: targetDateUpdate(for: targetDate, isEnabled: hasTargetDate, original: goal),
            initialAmount: initialAmountUpdate(for: initialAmount, original: goal),
            startDate: startDateUpdate(for: startDate, isEnabled: hasStartDate, original: goal)
        )
    }

    nonisolated static func isTargetDateSubmittable(
        _ date: Date,
        original goal: SavingsGoal?,
        planningRange: ClosedRange<Date>,
        calendar: Calendar
    ) -> Bool {
        if planningRange.contains(date) { return true }
        guard let existingTarget = goal?.targetDate.flatMap({
            SavingsGoalDateFormatter.parse($0, timeZone: calendar.timeZone)
        }) else { return false }
        return calendar.isDate(date, inSameDayAs: existingTarget)
    }

    nonisolated static func isFormSubmittable(
        name: String,
        targetAmount: Decimal?,
        startDate: Date?,
        targetDate: Date?,
        calendar: Calendar = .current
    ) -> Bool {
        guard !name.trimmingCharacters(in: .whitespaces).isEmpty else { return false }
        if let targetAmount, targetAmount <= 0 { return false }
        guard let startDate, let targetDate else { return true }
        return calendar.startOfDay(for: startDate) <= calendar.startOfDay(for: targetDate)
    }

    nonisolated static func isMonthlyContributionSubmittable(
        isEditing: Bool,
        decomposeEnabled: Bool,
        hasRemainingToSave: Bool,
        contribution: Decimal?
    ) -> Bool {
        isEditing || !decomposeEnabled || !hasRemainingToSave || (contribution ?? 0) > 0
    }

    nonisolated static func showsManualMonthlyContribution(
        isEditing: Bool,
        hasTargetDate: Bool,
        targetAmount: Decimal?
    ) -> Bool {
        !isEditing && (!hasTargetDate || targetAmount == nil)
    }

    nonisolated static func manualMonthlyContributionHint(hasTargetDate: Bool) -> String {
        hasTargetDate
            ? AppLocale.string("Ce montant sera prévu chaque mois, jusqu'à l'échéance.")
            : AppLocale.string("Ce montant alimentera ton pot chaque mois, sans échéance imposée.")
    }

    /// « 2'400 ÷ 8 mois, de novembre à juin. Tu peux changer le montant. »: the division behind
    /// the suggested monthly share, over the same budget periods as
    /// `SavingsPlanCalculator.suggestedMonthlyContribution`. `nil` when there is nothing to divide.
    static func decomposeContributionHint(
        remaining rawRemaining: Decimal,
        targetDate: Date,
        startDate: Date?,
        payDayOfMonth: Int?,
        currency: SupportedCurrency,
        now: Date = Date()
    ) -> String? {
        let current = BudgetPeriodCalculator.periodForDate(now, payDayOfMonth: payDayOfMonth)
        let chosenStart = startDate.map { BudgetPeriodCalculator.periodForDate($0, payDayOfMonth: payDayOfMonth) }
        let start = chosenStart.map { ($0.year, $0.month) > (current.year, current.month) ? $0 : current }
            ?? current
        let end = BudgetPeriodCalculator.periodForDate(targetDate, payDayOfMonth: payDayOfMonth)
        let monthCount = BudgetPeriodCalculator.periodIndex(end) - BudgetPeriodCalculator.periodIndex(start) + 1
        let remaining = rawRemaining.rounded(2)
        guard monthCount > 0, remaining > 0 else { return nil }
        let amount = remaining.asAmount(for: currency)
        let change = AppLocale.string("Tu peux changer le montant.")
        guard monthCount > 1 else {
            let month = Formatters.monthNameInText(for: end.month)
            return AppLocale.string("\(amount) en \(month).") + " " + change
        }
        // Past a year the month names repeat (« de décembre à décembre »): the years tell them apart.
        let label = { (period: BudgetPeriod) in
            let name = Formatters.monthNameInText(for: period.month)
            return monthCount > 12 ? "\(name) \(String(period.year))" : name
        }
        let from = label(start), to = label(end)
        let division = ReportWording.elides(from)
            ? AppLocale.string("\(amount) ÷ \(monthCount) mois, d'\(from) à \(to).")
            : AppLocale.string("\(amount) ÷ \(monthCount) mois, de \(from) à \(to).")
        return division + " " + change
    }
}

extension SavingsGoalFormSheet {
    /// « Décembre à juin n'ont pas encore de budget : tu les prévois depuis l'objectif. » for the
    /// months after this one, up to the échéance, that have no budget yet. Calendar months: the
    /// pay-day shift does not change which months exist.
    static func monthsWithoutBudgetNote(
        until targetDate: Date,
        budgets: [BudgetSparse],
        now: Date = Date(),
        calendar: Calendar = .current
    ) -> String? {
        let missing = (1...120).lazy
            .compactMap { calendar.date(byAdding: .month, value: $0, to: now) }
            .prefix { calendar.compare($0, to: targetDate, toGranularity: .month) != .orderedDescending }
            .map { calendar.dateComponents([.month, .year], from: $0) }
            .filter { date in !budgets.contains { $0.month == date.month && $0.year == date.year } }
            .compactMap(\.month)
        guard let first = missing.first, let last = Array(missing).last else { return nil }
        let from = Formatters.monthName(for: first)
        guard missing.count > 1 else {
            return AppLocale.string("\(from) n'a pas encore de budget : tu le prévois depuis l'objectif.")
        }
        let to = Formatters.monthNameInText(for: last)
        return AppLocale.string("\(from) à \(to) n'ont pas encore de budget : tu les prévois depuis l'objectif.")
    }
}
