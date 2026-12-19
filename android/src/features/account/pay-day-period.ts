import { getBudgetPeriodDates } from "pulpe-shared";

/**
 * The first and last day of the budget month, written short (`25 oct.`,
 * `24 nov.`). Kept apart so a screen can set an arrow or « au » between them.
 */
export function payDayPeriodBounds(
  month: number,
  year: number,
  payDayOfMonth: number | null,
  locale: string,
): { start: string; end: string } {
  const { startDate, endDate } = getBudgetPeriodDates(
    month,
    year,
    payDayOfMonth,
  );
  const formatter = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
  });

  return { start: formatter.format(startDate), end: formatter.format(endDate) };
}
