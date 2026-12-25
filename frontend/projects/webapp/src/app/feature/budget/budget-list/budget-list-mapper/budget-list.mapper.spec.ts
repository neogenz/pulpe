import { describe, it, expect } from 'vitest';
import type { Budget } from 'pulpe-shared';
import { createMockBudget } from '@app/testing/mock-factories';
import { buildCalendarYears } from './budget-list.mapper';

const LOCALE = 'fr-CH';
const CURRENT_YEAR = 2026;

function build(
  budgets: Budget[],
  payDayOfMonth: number | null = null,
  locale = LOCALE,
) {
  return buildCalendarYears(budgets, CURRENT_YEAR, payDayOfMonth, locale);
}

/** The month of the current year, among the 12 that are always there. */
function monthOf(
  month: number,
  budget: Partial<Budget> | null,
  payDayOfMonth: number | null = null,
  locale = LOCALE,
) {
  const budgets = budget
    ? [
        createMockBudget({
          id: 'budget-1',
          month,
          year: CURRENT_YEAR,
          ...budget,
        }),
      ]
    : [];
  return build(budgets, payDayOfMonth, locale)[0].months[month - 1];
}

describe('buildCalendarYears', () => {
  it('should return 8 years with 12 empty months when no budgets exist', () => {
    const result = build([]);

    expect(result.map(({ year }) => year)).toEqual([
      2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033,
    ]);
    for (const { months } of result) {
      expect(months.map(({ month }) => month)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
      ]);
      expect(months.every(({ hasContent }) => !hasContent)).toBe(true);
    }
  });

  it('should add the other years that hold a budget, once each and in order', () => {
    const result = build([
      createMockBudget({ month: 3, year: CURRENT_YEAR + 10 }),
      createMockBudget({ month: 6, year: CURRENT_YEAR + 1 }),
      createMockBudget({ month: 7, year: CURRENT_YEAR - 2 }),
      createMockBudget({ month: 1, year: CURRENT_YEAR - 2 }),
    ]);

    expect(result.map(({ year }) => year)).toEqual([
      2024, 2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2036,
    ]);
    expect(
      result[0].months
        .filter(({ hasContent }) => hasContent)
        .map(({ month }) => month),
    ).toEqual([1, 7]);
  });

  it('should put a budget on its month', () => {
    expect(monthOf(1, { remaining: undefined, endingBalance: 1500.5 })).toEqual(
      {
        id: 'budget-1',
        month: 1,
        year: CURRENT_YEAR,
        hasContent: true,
        value: 1500.5,
        displayName: 'janvier 2026',
        period: undefined,
        status: 'positive',
      },
    );
  });

  it('should leave the other months to be created', () => {
    expect(monthOf(6, null)).toEqual({
      id: '6-2026',
      month: 6,
      year: CURRENT_YEAR,
      hasContent: false,
      value: undefined,
      displayName: 'juin 2026',
      period: undefined,
      status: 'neutral',
    });
  });

  it.each([
    [{ remaining: 12, endingBalance: -5 }, 12, 'positive'],
    [{ remaining: -12, endingBalance: 5 }, -12, 'negative'],
    [{ remaining: 0, endingBalance: 5 }, 0, 'neutral'],
    [{ remaining: undefined, endingBalance: -5 }, -5, 'negative'],
    [{ remaining: undefined, endingBalance: null }, undefined, 'neutral'],
  ])('should show %o as %s, %s', (budget, value, status) => {
    expect(monthOf(3, budget)).toMatchObject({ value, status });
  });

  it('should name the months in the locale it is given', () => {
    expect(monthOf(12, null).displayName).toBe('décembre 2026');
    expect(monthOf(12, null, null, 'de-CH').displayName).toBe('Dezember 2026');
  });

  it('should say which days a month covers only with a pay day', () => {
    expect(monthOf(3, {}, null).period).toBeUndefined();
    expect(monthOf(3, {}, 1).period).toBeUndefined();
    expect(monthOf(3, {}, 25).period).toBeDefined();
    expect(monthOf(3, null, 25).period).toBeDefined();
  });
});
