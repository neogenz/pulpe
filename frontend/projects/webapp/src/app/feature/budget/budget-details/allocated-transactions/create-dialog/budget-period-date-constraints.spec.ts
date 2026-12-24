import { describe, it, expect } from 'vitest';
import { computeBudgetPeriodDateConstraints } from './budget-period-date-constraints';

describe('computeBudgetPeriodDateConstraints', () => {
  it('should return min/max dates for current month budget', () => {
    const now = new Date(2026, 0, 15); // 15 Jan 2026

    const result = computeBudgetPeriodDateConstraints(1, 2026, null, now);

    expect(result.minDate).toBeDefined();
    expect(result.maxDate).toBeDefined();
    expect(result.minDate.getTime()).toBeLessThanOrEqual(
      result.maxDate.getTime(),
    );
  });

  it('should return min/max dates for past month budget', () => {
    const now = new Date(2026, 0, 15); // 15 Jan 2026

    const result = computeBudgetPeriodDateConstraints(6, 2025, null, now);

    expect(result.minDate).toBeDefined();
    expect(result.maxDate).toBeDefined();
    expect(result.minDate.getMonth()).toBe(5); // June (0-indexed)
    expect(result.maxDate.getMonth()).toBe(5);
  });

  it('should return min/max dates for future month budget', () => {
    const now = new Date(2026, 0, 15); // 15 Jan 2026

    const result = computeBudgetPeriodDateConstraints(3, 2026, null, now);

    expect(result.minDate).toBeDefined();
    expect(result.maxDate).toBeDefined();
    expect(result.minDate.getMonth()).toBe(2); // March (0-indexed)
    expect(result.maxDate.getMonth()).toBe(2);
  });

  it('should handle year boundary with null payDayOfMonth', () => {
    const now = new Date(2025, 11, 20); // 20 Dec 2025

    const result = computeBudgetPeriodDateConstraints(12, 2025, null, now);

    expect(result.minDate).toBeDefined();
    expect(result.maxDate).toBeDefined();
  });

  it('should handle custom payDayOfMonth in first half of month', () => {
    const now = new Date(2026, 0, 10); // 10 Jan 2026

    // payDay=5, first half: period is named after start month
    const result = computeBudgetPeriodDateConstraints(1, 2026, 5, now);

    expect(result.minDate).toBeDefined();
    expect(result.maxDate).toBeDefined();
    expect(result.minDate.getDate()).toBe(5);
  });

  it('should handle custom payDayOfMonth in second half of month', () => {
    const now = new Date(2025, 5, 27); // 27 Jun 2025

    // payDay=25, second half: period named after end month
    const result = computeBudgetPeriodDateConstraints(7, 2025, 25, now);

    expect(result.minDate).toBeDefined();
    expect(result.maxDate).toBeDefined();
    expect(result.minDate.getDate()).toBe(25);
  });

  it('should return correct period dates for standard calendar month', () => {
    const now = new Date(2026, 2, 15); // 15 Mar 2026

    const result = computeBudgetPeriodDateConstraints(3, 2026, null, now);

    expect(result.minDate.getMonth()).toBe(2); // March (0-indexed)
    expect(result.minDate.getDate()).toBe(1);
    expect(result.maxDate.getMonth()).toBe(2);
    expect(result.maxDate.getDate()).toBe(31);
  });

  it('should return correct period dates for past month with payDay', () => {
    const now = new Date(2026, 5, 15); // 15 Jun 2026

    // payDay=10, budget for March 2026
    const result = computeBudgetPeriodDateConstraints(3, 2026, 10, now);

    expect(result.minDate).toBeDefined();
    expect(result.maxDate).toBeDefined();
    expect(result.minDate.getDate()).toBe(10);
  });

  it('should return today as defaultDate when today is within the period', () => {
    const now = new Date(2026, 0, 15); // 15 Jan 2026

    const result = computeBudgetPeriodDateConstraints(1, 2026, null, now);

    expect(result.defaultDate.getTime()).toBe(new Date(2026, 0, 15).getTime());
  });

  it('should include the full final day of the period', () => {
    const now = new Date(2026, 0, 31, 18, 30);

    const result = computeBudgetPeriodDateConstraints(1, 2026, null, now);

    expect(result.defaultDate).toEqual(now);
    expect(result.maxDate).toEqual(new Date(2026, 0, 31, 23, 59, 59, 999));
  });

  it('should return minDate as defaultDate when today is outside the period', () => {
    const now = new Date(2026, 5, 15); // 15 Jun 2026

    const result = computeBudgetPeriodDateConstraints(3, 2026, null, now);

    expect(result.defaultDate.getTime()).toBe(result.minDate.getTime());
  });
});
