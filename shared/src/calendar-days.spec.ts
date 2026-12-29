import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  startOfDay,
  toIsoDate,
} from './calendar-days.js';

// The clocks change on 29 March and 25 October 2026: those days last 23 and 25 hours.
process.env.TZ = 'Europe/Zurich';

describe('calendar days', () => {
  it('runs in a zone where a day can last 23 hours', () => {
    expect(
      new Date(2026, 2, 30).getTime() - new Date(2026, 2, 29).getTime(),
    ).toBe(23 * 3_600_000);
  });

  it.each([
    ['a 23-hour day', new Date(2026, 2, 29), new Date(2026, 2, 30), 1],
    ['a 25-hour day', new Date(2026, 9, 25), new Date(2026, 9, 26), 1],
    ['a month with a change', new Date(2026, 2, 1), new Date(2026, 3, 1), 31],
    ['a late hour', new Date(2026, 5, 1, 23), new Date(2026, 5, 2, 1), 1],
    ['the same day', new Date(2026, 5, 1, 1), new Date(2026, 5, 1, 23), 0],
    ['a past day', new Date(2026, 5, 2), new Date(2026, 5, 1), -1],
  ])('counts %s', (_label, from, to, expected) => {
    expect(daysBetween(from, to)).toBe(expected);
  });

  it('keeps the hour across a clock change', () => {
    expect(addDays(new Date(2026, 2, 23, 8, 30), 7)).toEqual(
      new Date(2026, 2, 30, 8, 30),
    );
    expect(addDays(new Date(2026, 0, 1, 8, 30), -1)).toEqual(
      new Date(2025, 11, 31, 8, 30),
    );
  });

  it('reads the local day, where UTC is still the day before', () => {
    const midnight = startOfDay(new Date(2026, 2, 5, 14));

    expect(toIsoDate(midnight)).toBe('2026-03-05');
  });

  it('writes the year 26 on four digits', () => {
    const typed = new Date(2026, 0, 1);
    typed.setFullYear(26);

    expect(toIsoDate(typed)).toBe('0026-01-01');
  });
});
