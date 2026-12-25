import { describe, it, expect, mock } from 'bun:test';
import { RemoveSavingsGoalUseCase } from './remove-savings-goal.use-case';
import type { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const mockUser = createMockAuthenticatedUser();

function build() {
  const mockRepo = {
    delete: mock().mockResolvedValue(undefined),
    applyDeletion: mock().mockResolvedValue({
      touchedBudgetIds: ['budget-1', 'budget-2'],
    }),
  };
  const budgetRecalculation = {
    recalculate: mock().mockResolvedValue(undefined),
  };
  const useCase = new RemoveSavingsGoalUseCase(
    mockRepo as unknown as SupabaseSavingsGoalRepository,
    budgetRecalculation as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  return { mockRepo, budgetRecalculation, useCase };
}

describe('RemoveSavingsGoalUseCase', () => {
  it('deletes without a scope and recalculates nothing', async () => {
    const { mockRepo, budgetRecalculation, useCase } = build();

    await useCase.execute('goal-1', mockUser);

    expect(mockRepo.delete).toHaveBeenCalledWith('goal-1');
    expect(mockRepo.applyDeletion).not.toHaveBeenCalled();
    expect(budgetRecalculation.recalculate).toHaveBeenCalledWith([]);
  });

  it('recalculates nothing when the delete fails', async () => {
    const { mockRepo, budgetRecalculation, useCase } = build();

    const error = new Error('delete failed');
    mockRepo.delete.mockRejectedValueOnce(error);

    await expect(useCase.execute('goal-1', mockUser)).rejects.toThrow(error);

    expect(budgetRecalculation.recalculate).not.toHaveBeenCalled();
  });

  it('applies an explicit scope and recalculates the touched budgets', async () => {
    const { mockRepo, budgetRecalculation, useCase } = build();

    const command = {
      mode: 'goal_and_forecasts' as const,
      revision: { templateLines: [], budgetLines: [], transactions: [] },
    };

    await useCase.execute('goal-1', mockUser, command);

    expect(mockRepo.applyDeletion).toHaveBeenCalledWith('goal-1', command);
    expect(budgetRecalculation.recalculate.mock.calls).toEqual([
      [['budget-1', 'budget-2']],
    ]);
  });

  it('marks a recalculation failure as post-commit and non-retentable', async () => {
    const { budgetRecalculation, useCase } = build();

    const recalcError = new Error('recalc failed');
    budgetRecalculation.recalculate.mockRejectedValueOnce(recalcError);

    await expect(
      useCase.execute('goal-1', mockUser, {
        mode: 'goal_forecasts_and_transactions',
        revision: { templateLines: [], budgetLines: [], transactions: [] },
      }),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_DELETION_RECALCULATION_FAILED',
      cause: recalcError,
      loggingContext: {
        partialFailure: true,
        affectedBudgetIds: ['budget-1', 'budget-2'],
      },
    });
  });
});
