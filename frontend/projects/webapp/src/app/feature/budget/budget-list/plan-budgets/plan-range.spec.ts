import { BUDGET_MAX_YEAR, BUDGET_MIN_YEAR } from 'pulpe-shared';
import { describe, expect, it } from 'vitest';
import {
  defaultPlanRange,
  planBudgetCount,
  planRangeErrorKey,
} from './plan-range';

const range = (from: [number, number], to: [number, number]) => ({
  startPeriod: new Date(from[0], from[1] - 1, 1),
  endPeriod: new Date(to[0], to[1] - 1, 1),
});

describe('plan range', () => {
  it('defaults to twelve inclusive periods across a year boundary', () => {
    const defaults = defaultPlanRange({ month: 9, year: 2026 });

    expect(defaults).toEqual(range([2026, 9], [2027, 8]));
    expect(planBudgetCount(defaults)).toBe(12);
    expect(planRangeErrorKey(defaults)).toBeNull();
  });

  it('counts both endpoints', () => {
    expect(planBudgetCount(range([2026, 12], [2027, 2]))).toBe(3);
  });

  it.each([
    [range([2026, 9], [2026, 8]), 'budget.planEndBeforeStart'],
    [range([2026, 1], [2028, 12]), null],
    [range([2026, 1], [2029, 1]), 'budget.planRangeTooLong'],
    [range([BUDGET_MIN_YEAR, 1], [BUDGET_MIN_YEAR, 2]), null],
    [
      range([BUDGET_MIN_YEAR - 1, 12], [BUDGET_MIN_YEAR, 2]),
      'budget.planInvalidPeriod',
    ],
    [
      range([BUDGET_MAX_YEAR, 12], [BUDGET_MAX_YEAR + 1, 1]),
      'budget.planInvalidPeriod',
    ],
  ])('says why %o cannot be planned', (planned, errorKey) => {
    expect(planRangeErrorKey(planned)).toBe(errorKey);
  });
});
