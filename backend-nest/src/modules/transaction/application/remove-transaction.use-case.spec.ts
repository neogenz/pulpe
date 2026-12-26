import { describe, it, expect, mock } from 'bun:test';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { RemoveTransactionUseCase } from './remove-transaction.use-case';
import type { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const mockUser = createMockAuthenticatedUser();

function build() {
  const mockRepo = {
    findMutationContext: mock().mockResolvedValue({
      budgetId: 'budget-1',
      budgetLineId: null,
      kind: 'expense',
      amount: 50,
      sourceSavingsGoalId: null,
      sourceSavingsGoalName: null,
    }),
    delete: mock().mockResolvedValue(undefined),
  };
  const mockBudget = { recalculate: mock().mockResolvedValue(undefined) };
  const useCase = new RemoveTransactionUseCase(
    mockRepo as unknown as SupabaseTransactionRepository,
    mockBudget as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  return { mockRepo, mockBudget, useCase };
}

describe('RemoveTransactionUseCase', () => {
  it('reports a recalculation that fails after the write', async () => {
    const { mockBudget, useCase } = build();
    mockBudget.recalculate.mockRejectedValueOnce(new Error('DB unreachable'));

    await expect(useCase.execute('txn-1', mockUser)).rejects.toMatchObject({
      code: 'ERR_TRANSACTION_DELETE_FAILED',
    });
  });

  it('should not recalculate when the transaction has no budget_id (PGRST116 path)', async () => {
    const { mockRepo, mockBudget, useCase } = build();
    mockRepo.findMutationContext.mockResolvedValueOnce(null);

    await useCase.execute('orphan-txn', mockUser);

    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('should refuse an id that is not a movement when the caller requires one', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findMutationContext.mockResolvedValueOnce(null);

    await expect(
      useCase.execute('forecast-id', mockUser, { mustExist: true }),
    ).rejects.toMatchObject({ code: 'ERR_TRANSACTION_NOT_FOUND' });
    expect(mockRepo.delete).not.toHaveBeenCalled();
  });

  it.each([
    ['goal-1', ERROR_DEFINITIONS.TRANSACTION_DELETE_FAILED],
    // The goal is gone: the movement is an ordinary one again.
    [null, ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND],
  ])(
    'should delete a movement taken from the goal %s and recalculate its month',
    async (sourceSavingsGoalId, failure) => {
      const { mockRepo, mockBudget, useCase } = build();
      mockRepo.findMutationContext.mockResolvedValueOnce({
        budgetId: 'budget-1',
        budgetLineId: null,
        kind: 'income',
        amount: 3500,
        sourceSavingsGoalId,
        sourceSavingsGoalName: 'Maison',
      });

      await useCase.execute('txn-1', mockUser);

      expect(mockRepo.delete).toHaveBeenCalledWith('txn-1', failure);
      expect(mockBudget.recalculate).toHaveBeenCalledTimes(1);
    },
  );
});
