import {
  type Budget,
  type BudgetPeriod,
  formatBudgetPeriod,
  periodIndex,
} from 'pulpe-shared';
import {
  type CalendarMonth,
  type CalendarYear,
} from '@ui/calendar/calendar-types';

const YEARS_TO_DISPLAY = 8;

/** Every year that holds a budget, and the next ones from `currentYear`, always with its 12 months. */
export function buildCalendarYears(
  budgets: readonly Budget[],
  currentYear: number,
  payDayOfMonth: number | null,
  locale: string,
): CalendarYear[] {
  const budgetByPeriod = new Map(
    budgets.map((budget) => [periodIndex(budget), budget]),
  );
  const years = new Set([
    ...budgets.map(({ year }) => year),
    ...Array.from({ length: YEARS_TO_DISPLAY }, (_, i) => currentYear + i),
  ]);
  return [...years]
    .toSorted((a, b) => a - b)
    .map((year) => ({
      year,
      months: Array.from({ length: 12 }, (_, i) => {
        const period = { month: i + 1, year };
        const budget = budgetByPeriod.get(periodIndex(period));
        return toCalendarMonth(period, budget, payDayOfMonth, locale);
      }),
    }));
}

function toCalendarMonth(
  { month, year }: BudgetPeriod,
  budget: Budget | undefined,
  payDayOfMonth: number | null,
  locale: string,
): CalendarMonth {
  const value = budget?.remaining ?? budget?.endingBalance ?? undefined;
  return {
    id: budget?.id ?? `${month}-${year}`,
    month,
    year,
    hasContent: budget !== undefined,
    value,
    // In the interface language, like everything around it.
    displayName: new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
    }).format(new Date(year, month - 1)),
    period:
      payDayOfMonth && payDayOfMonth !== 1
        ? formatBudgetPeriod(month, year, payDayOfMonth, locale)
        : undefined,
    status: statusOf(value),
  };
}

function statusOf(value = 0): CalendarMonth['status'] {
  if (value > 0) return 'positive';
  return value < 0 ? 'negative' : 'neutral';
}
