import { describe, it, expect, mock } from 'bun:test';
import { RemoveTransactionUseCase } from './remove-transaction.use-case';
import type { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { SavingsGoalWithdrawalPolicyService } from '@modules/savings-goal/application/savings-goal-withdrawal-policy.service';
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
    deleteWithdrawal: mock().mockResolvedValue(undefined),
  };
  const mockWithdrawalPolicy = {
    runAgainstBalance: mock().mockImplementation((input) => input.write(3)),
  };
  const mockBudget = { recalculate: mock().mockResolvedValue(undefined) };
  const useCase = new RemoveTransactionUseCase(
    mockRepo as unknown as SupabaseTransactionRepository,
    mockBudget as unknown as RecalculateBudgetBalancesUseCase,
    mockWithdrawalPolicy as unknown as SavingsGoalWithdrawalPolicyService,
    createMockPinoLogger(),
  );
  return { mockRepo, mockWithdrawalPolicy, mockBudget, useCase };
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
    expect(mockRepo.deleteWithdrawal).not.toHaveBeenCalled();
  });

  describe('savings-goal withdrawal (PUL-329)', () => {
    it('should return the stock under the revision, debiting nothing', async () => {
      const { mockRepo, mockWithdrawalPolicy, useCase } = build();
      mockRepo.findMutationContext.mockResolvedValueOnce({
        budgetId: 'budget-1',
        budgetLineId: null,
        kind: 'income',
        amount: 3500,
        sourceSavingsGoalId: 'goal-1',
        sourceSavingsGoalName: 'Maison',
      });

      await useCase.execute('txn-1', mockUser);

      const [input] = mockWithdrawalPolicy.runAgainstBalance.mock.calls[0];
      expect(input.goalId).toBe('goal-1');
      expect(input.debit).toBe(0);
      expect(mockRepo.deleteWithdrawal).toHaveBeenCalledWith('txn-1', 3);
      expect(mockRepo.delete).not.toHaveBeenCalled();
    });

    it('should delete a broken link the ordinary way — no balance left to defend', async () => {
      const { mockRepo, mockWithdrawalPolicy, useCase } = build();
      mockRepo.findMutationContext.mockResolvedValueOnce({
        budgetId: 'budget-1',
        budgetLineId: null,
        kind: 'income',
        amount: 3500,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: 'Maison',
      });

      await useCase.execute('txn-1', mockUser);

      expect(mockWithdrawalPolicy.runAgainstBalance).not.toHaveBeenCalled();
      expect(mockRepo.delete).toHaveBeenCalledWith('txn-1');
    });
  });
});
