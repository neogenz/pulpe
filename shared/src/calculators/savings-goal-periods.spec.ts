import { describe, expect, it } from 'vitest';
import { savingsGoalPeriods } from './savings-goal-periods.js';

const index = (year: number, month: number): number => year * 12 + month;
const now = new Date(2026, 9, 28); // payDay 27: already the November period

describe('savingsGoalPeriods', () => {
  it('places the created, start, current and target periods by pay day', () => {
    const periods = savingsGoalPeriods(
      {
        createdAt: '2026-03-10T12:00:00Z',
        startDate: '2027-01-27',
        targetDate: '2027-06-12',
      },
      27,
      now,
    );

    expect(periods).toEqual({
      created: index(2026, 3),
      current: index(2026, 11),
      start: index(2027, 2),
      first: index(2027, 2),
      target: index(2027, 6),
    });
  });

  it('starts at the creation period and has no target without dates', () => {
    const periods = savingsGoalPeriods(
      { createdAt: '2026-03-10T12:00:00Z', targetDate: null },
      null,
      now,
    );

    expect(periods.start).toBe(index(2026, 3));
    expect(periods.first).toBe(index(2026, 10));
    expect(periods.target).toBeNull();
  });
});
