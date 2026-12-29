import { afterEach, describe, expect, it, mock, setSystemTime } from 'bun:test';
import { createMockAuthenticatedUser, doubleOf } from '@/test/test-mocks';
import type { ReadBudgetMonthUseCase } from '@modules/budget/application/read-budget-month.use-case';
import type { FindAllTagsUseCase } from '@modules/tag/application/find-all-tags.use-case';
import { GetCurrentMonthTool } from './get-current-month.tool';
import { GetMonthTool } from './get-month.tool';

afterEach(() => setSystemTime());

describe('GetCurrentMonthTool business timezone', () => {
  it.each([
    ['2026-08-31T21:59:59Z', null, 8, 2026],
    ['2026-08-31T22:00:00Z', null, 9, 2026],
    ['2026-12-31T23:00:00Z', null, 1, 2027],
    ['2026-09-04T22:00:00Z', 5, 9, 2026],
    ['2026-09-26T21:59:59Z', 27, 9, 2026],
    ['2026-09-26T22:00:00Z', 27, 10, 2026],
    ['2026-10-31T23:00:00Z', null, 11, 2026],
  ] as const)(
    'should resolve %s with payday %s as %s/%s in Zurich',
    async (instant, payDayOfMonth, month, year) => {
      setSystemTime(new Date(instant));
      const readMonth = mock(async () => null);
      const user = createMockAuthenticatedUser({ payDayOfMonth });

      const result = await new GetCurrentMonthTool(
        new GetMonthTool(
          doubleOf<ReadBudgetMonthUseCase>({ readMonth }),
          doubleOf<FindAllTagsUseCase>({ execute: async () => [] }),
        ),
      ).execute({}, user);

      expect(readMonth).toHaveBeenCalledWith(month, year, user);
      expect(result.text).toBe(`Aucun budget pour ${month}/${year}.`);
    },
  );
});
