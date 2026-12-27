import { describe, expect, it } from 'vitest';
import {
  BUDGET_MAX_YEAR,
  BUDGET_MIN_YEAR,
  budgetPeriodSchema,
  budgetLineSpreadFromLineCreateSchema,
} from '../schemas.js';
import { refusals } from './test-helpers.js';

const spreadOver = (period: { month: number; year: number }) =>
  refusals(budgetLineSpreadFromLineCreateSchema, {
    periods: [{ month: 6, year: 2026 }, period],
  });

describe('the period of a budget', () => {
  it.each([
    { month: 1, year: BUDGET_MIN_YEAR },
    { month: 12, year: BUDGET_MAX_YEAR },
  ])('accepts $month/$year', (period) => {
    expect(spreadOver(period)).toEqual([]);
  });

  it.each([
    [{ month: 0, year: 2026 }, 'periods.1.month too_small'],
    [{ month: 13, year: 2026 }, 'periods.1.month too_big'],
    [{ month: 6, year: BUDGET_MIN_YEAR - 1 }, 'periods.1.year too_small'],
    [{ month: 6, year: BUDGET_MAX_YEAR + 1 }, 'periods.1.year too_big'],
  ])('refuses %j', (period, refusal) => {
    expect(spreadOver(period)).toEqual([refusal]);
  });

  // A goal may start before the first year a budget can be created for.
  it('has no year limit in a savings plan', () => {
    for (const year of [BUDGET_MIN_YEAR - 1, BUDGET_MAX_YEAR + 1]) {
      expect(budgetPeriodSchema.safeParse({ month: 6, year }).success).toBe(
        true,
      );
    }
  });
});
