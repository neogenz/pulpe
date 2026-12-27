import { describe, it, expect } from 'vitest';
import { computeBudgetPeriodDateConstraints } from './budget-period-date-constraints';

const endOf = (year: number, month: number, day: number) =>
  new Date(year, month - 1, day, 23, 59, 59, 999);

describe('computeBudgetPeriodDateConstraints', () => {
  it.each([
    [
      'the calendar month',
      3,
      2026,
      null,
      new Date(2026, 2, 1),
      endOf(2026, 3, 31),
    ],
    [
      'a month of the past',
      6,
      2025,
      null,
      new Date(2025, 5, 1),
      endOf(2025, 6, 30),
    ],
    [
      'December, to the last day of the year',
      12,
      2025,
      null,
      new Date(2025, 11, 1),
      endOf(2025, 12, 31),
    ],
    [
      'a pay day in the first half: the period starts in its own month',
      1,
      2026,
      5,
      new Date(2026, 0, 5),
      endOf(2026, 2, 4),
    ],
    ['the 10th', 3, 2026, 10, new Date(2026, 2, 10), endOf(2026, 4, 9)],
    [
      'a pay day in the second half: the period ends in its own month',
      7,
      2025,
      25,
      new Date(2025, 5, 25),
      endOf(2025, 7, 24),
    ],
  ])('spans %s', (_, month, year, payDay, minDate, maxDate) => {
    expect(
      computeBudgetPeriodDateConstraints(
        month,
        year,
        payDay,
        new Date(2026, 0, 15),
      ),
    ).toMatchObject({ minDate, maxDate });
  });

  it.each([
    ['today inside the period', new Date(2026, 0, 15), new Date(2026, 0, 15)],
    [
      'its last evening included',
      new Date(2026, 0, 31, 18, 30),
      new Date(2026, 0, 31, 18, 30),
    ],
    [
      'the first day when today is outside',
      new Date(2026, 5, 15),
      new Date(2026, 0, 1),
    ],
  ])('proposes %s', (_, now, defaultDate) => {
    expect(
      computeBudgetPeriodDateConstraints(1, 2026, null, now).defaultDate,
    ).toEqual(defaultDate);
  });
});
