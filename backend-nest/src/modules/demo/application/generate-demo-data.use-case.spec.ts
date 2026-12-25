import { describe, it, expect, mock } from 'bun:test';
import type { SupabaseDemoRepository } from '../infrastructure/persistence/supabase-demo.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { DemoRows } from '../domain/demo-rows';
import { GenerateDemoDataUseCase } from './generate-demo-data.use-case';
import { createMockPinoLogger } from '@/test/test-mocks';

function setup(insertAll: (...args: unknown[]) => Promise<void>) {
  const recalculate = mock(async (_budgetIds: string[]) => {});
  const useCase = new GenerateDemoDataUseCase(
    { insertAll } as unknown as SupabaseDemoRepository,
    { recalculate } as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  return { useCase, recalculate };
}

describe('GenerateDemoDataUseCase', () => {
  it('writes the rows of the user, then computes the balance of each month', async () => {
    const supabase = {} as AuthenticatedSupabaseClient;
    const insertAll = mock(async (..._args: unknown[]) => {
      expect(recalculate).not.toHaveBeenCalled();
    });
    const { useCase, recalculate } = setup(insertAll);

    await useCase.execute('user-7', supabase);

    const [userId, rows, client] = insertAll.mock.calls[0]!;
    expect(userId).toBe('user-7');
    expect(client).toBe(supabase);
    const { budgets } = rows as DemoRows;
    expect(new Set(budgets.map((budget) => budget.user_id))).toEqual(
      new Set(['user-7']),
    );
    expect(recalculate.mock.calls).toEqual([[budgets.map(({ id }) => id)]]);
  });

  it('lets a refused write reach the caller, without a balance', async () => {
    const { useCase, recalculate } = setup(async () => {
      throw new Error('DB error');
    });

    await expect(
      useCase.execute('user-1', {} as AuthenticatedSupabaseClient),
    ).rejects.toThrow('DB error');
    expect(recalculate).not.toHaveBeenCalled();
  });
});
