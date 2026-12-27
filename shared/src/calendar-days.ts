const MILLISECONDS_PER_DAY = 86_400_000;

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Keeps the hour: a reminder set at 8:30 stays at 8:30 when the clocks change. */
export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/** Whole calendar days, whatever the hours. Rounded because a day lasts 23 or 25 hours when the clocks change. */
export function daysBetween(from: Date, to: Date): number {
  return Math.round(
    (startOfDay(to).getTime() - startOfDay(from).getTime()) /
      MILLISECONDS_PER_DAY,
  );
}

/** The local day as `yyyy-MM-dd`; `toISOString` would give the UTC one. */
export function toIsoDate(date: Date): string {
  // Four digits, so that a year typed as « 26 » still sorts before today.
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
