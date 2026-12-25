import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { daysBetween, startOfDay } from './calendar-days.js';

describe('calendar days in a zone that changes its clocks', () => {
  const zone = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = 'Europe/Zurich';
  });
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  it('counts a 23-hour spring day and a 25-hour autumn day as one day each', () => {
    // 29 March and 25 October 2026.
    expect(
      new Date(2026, 2, 30).getTime() - new Date(2026, 2, 29).getTime(),
    ).toBe(23 * 3_600_000);
    expect(daysBetween(new Date(2026, 2, 28), new Date(2026, 2, 30))).toBe(2);
    expect(daysBetween(new Date(2026, 2, 29), new Date(2026, 2, 30))).toBe(1);
    expect(daysBetween(new Date(2026, 9, 25), new Date(2026, 9, 26))).toBe(1);
    expect(daysBetween(new Date(2026, 9, 24), new Date(2026, 10, 24))).toBe(31);
  });

  it('counts the days of the calendar, not the hours between two times', () => {
    const late = new Date(2026, 9, 24, 23, 59);
    const early = new Date(2026, 9, 25, 0, 1);

    expect(daysBetween(late, early)).toBe(1);
    expect(daysBetween(early, late)).toBe(-1);
    expect(daysBetween(late, new Date(2026, 9, 24, 0, 1))).toBe(0);
  });

  it('starts a day at its midnight', () => {
    expect(startOfDay(new Date(2026, 9, 25, 15, 30))).toEqual(
      new Date(2026, 9, 25),
    );
  });
});
