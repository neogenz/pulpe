import { getBudgetPeriodDates } from "pulpe-shared";

import { ofMonth } from "@/core/ui/date-format";

const MS_PER_DAY = 86_400_000;

function startOfDay(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

const daysBetween = (from: Date, to: Date) =>
  Math.round((startOfDay(to) - startOfDay(from)) / MS_PER_DAY);

export interface PeriodProgress {
  start: Date;
  end: Date;
  /** Days left before the period starts; `null` once it has. */
  startsIn: number | null;
  /** Days from today to the last day of the period, only while it is running. */
  daysLeft: number | null;
}

/**
 * Where "now" falls in a budget's period, for the note beside the month's
 * figure and the line under its title.
 */
export function periodProgress(
  month: number,
  year: number,
  payDayOfMonth: number | null,
  now: Date,
): PeriodProgress {
  const { startDate, endDate } = getBudgetPeriodDates(
    month,
    year,
    payDayOfMonth,
  );
  const untilStart = daysBetween(now, startDate);
  const elapsed = daysBetween(startDate, now);
  const count = daysBetween(startDate, endDate) + 1;
  const isRunning = elapsed >= 0 && elapsed < count;

  return {
    start: startDate,
    end: endDate,
    startsIn: untilStart > 0 ? untilStart : null,
    daysLeft: isRunning ? daysBetween(now, endDate) : null,
  };
}

/** French writes « d'avril » rather than « de avril »: the other languages translate both keys alike. */
export function elidesMonth(monthName: string): boolean {
  return ofMonth(monthName).startsWith("d'");
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** « 25 oct. au 24 nov. », under the month's title. */
export function periodRange(
  progress: PeriodProgress,
  formatDate: (date: Date) => string,
  t: Translate,
): string {
  return t("budgets.detail.period.range", {
    start: formatDate(progress.start),
    end: formatDate(progress.end),
  });
}

/**
 * The hand note beside the figure: « pour 21 jours » while the month runs,
 * « dans 22 jours » before it starts, nothing once it is over or on its last
 * day, when there is no time left to speak of.
 */
export function periodNote(
  progress: PeriodProgress,
  t: Translate,
): string | null {
  if (progress.startsIn !== null) {
    return t("budgets.detail.note.upcoming", { count: progress.startsIn });
  }
  return progress.daysLeft === null || progress.daysLeft === 0
    ? null
    : t("budgets.detail.note.remaining", { count: progress.daysLeft });
}
