import { describe, expect, it, mock } from 'bun:test';
import type { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { FindAllSparseBudgetsUseCase } from './find-all-sparse-budgets.use-case';
import type { FindBudgetWithDetailsUseCase } from './find-budget-with-details.use-case';
import { createMockAuthenticatedUser, doubleOf } from '@/test/test-mocks';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import { ReadBudgetMonthUseCase } from './read-budget-month.use-case';

const user = createMockAuthenticatedUser({ id: 'u' });

function build(fetchBudgetById: (...args: unknown[]) => Promise<unknown>) {
  return new ReadBudgetMonthUseCase(
    { fetchBudgetById } as unknown as SupabaseBudgetRepository,
    doubleOf<FindBudgetWithDetailsUseCase>({}),
    doubleOf<FindAllSparseBudgetsUseCase>({}),
  );
}

describe('ReadBudgetMonthUseCase.budgetExists', () => {
  it('should look the budget up for the current user', async () => {
    const fetch = mock(async (..._args: unknown[]) => ({ id: 'b1' }));

    expect(await build(fetch).budgetExists('b1', user)).toBe(true);
    expect(fetch).toHaveBeenCalledWith('b1', 'u');
  });

  it('should answer false for a missing or foreign id', async () => {
    const notFound = build(async () => {
      throw new BusinessException(ERROR_DEFINITIONS.BUDGET_NOT_FOUND, {
        id: 'x',
      });
    });

    expect(await notFound.budgetExists('x', user)).toBe(false);
  });

  it('should not hide a read failure', async () => {
    const failing = build(async () => {
      throw new BusinessException(ERROR_DEFINITIONS.BUDGET_FETCH_FAILED);
    });

    await expect(failing.budgetExists('b1', user)).rejects.toMatchObject({
      code: 'ERR_BUDGET_FETCH_FAILED',
    });
  });
});
