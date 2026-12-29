import { getBudgetPeriodDates } from 'pulpe-shared';

export interface BudgetPeriodDateConstraints {
  minDate: Date;
  maxDate: Date;
  defaultDate: Date;
}

export function computeBudgetPeriodDateConstraints(
  budgetMonth: number,
  budgetYear: number,
  payDayOfMonth: number | null,
  now = new Date(),
): BudgetPeriodDateConstraints {
  const { startDate, endDate } = getBudgetPeriodDates(
    budgetMonth,
    budgetYear,
    payDayOfMonth,
  );
  const maxDate = new Date(endDate);
  maxDate.setHours(23, 59, 59, 999);

  const defaultDate = now >= startDate && now <= maxDate ? now : startDate;

  return { minDate: startDate, maxDate, defaultDate };
}
