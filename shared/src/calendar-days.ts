const MILLISECONDS_PER_DAY = 86_400_000;

/** Midnight of that day, on the device's clock. */
export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Whole calendar days from `from` to `to`, whatever their hours. Rounded rather
 * than truncated: a clock change leaves one of the days with 23 or 25 hours.
 */
export function daysBetween(from: Date, to: Date): number {
  return Math.round(
    (startOfDay(to).getTime() - startOfDay(from).getTime()) /
      MILLISECONDS_PER_DAY,
  );
}
