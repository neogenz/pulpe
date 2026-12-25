import { describe, expect, it, mock } from 'bun:test';
import type { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { ApplySavingsGoalGenerationStopUseCase } from './apply-savings-goal-generation-stop.use-case';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const mockUser = createMockAuthenticatedUser();

function build() {
  const repo = {
    findById: mock().mockResolvedValue({ id: 'goal-1' }),
    applyGenerationStop: mock().mockResolvedValue({
      affectedLineIds: ['line-1'],
      touchedBudgetIds: ['budget-1'],
    }),
  };
  const budgetRecalculation = {
    recalculate: mock().mockResolvedValue(undefined),
  };
  const useCase = new ApplySavingsGoalGenerationStopUseCase(
    repo as unknown as SupabaseSavingsGoalRepository,
    budgetRecalculation as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  return { budgetRecalculation, useCase };
}

describe('ApplySavingsGoalGenerationStopUseCase', () => {
  it('applies the decision and refreshes the touched budgets', async () => {
    const { budgetRecalculation, useCase } = build();

    const result = await useCase.execute(
      'goal-1',
      { mode: 'freeze', budgetLineIds: ['line-1'] },
      mockUser,
    );

    expect(result).toEqual({ affectedCount: 1 });
    expect(budgetRecalculation.recalculate).toHaveBeenCalledWith(['budget-1']);
  });

  it('distinguishes a committed decision when recalculation fails', async () => {
    const { budgetRecalculation, useCase } = build();

    const recalcError = new Error('recalc failed');
    budgetRecalculation.recalculate.mockRejectedValue(recalcError);

    await expect(
      useCase.execute(
        'goal-1',
        { mode: 'remove', budgetLineIds: ['line-1'] },
        mockUser,
      ),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_GENERATION_STOP_RECALCULATION_FAILED',
      cause: recalcError,
      loggingContext: { partialFailure: true, affectedBudgetIds: ['budget-1'] },
    });
  });
});
