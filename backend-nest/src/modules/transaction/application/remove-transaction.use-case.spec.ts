import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { RemoveTransactionUseCase } from './remove-transaction.use-case';
import { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { SavingsGoalWithdrawalPolicyService } from '@modules/savings-goal/application/savings-goal-withdrawal-policy.service';
import { BusinessException } from '@common/exceptions/business.exception';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

describe('RemoveTransactionUseCase', () => {
  let useCase: RemoveTransactionUseCase;
  let mockRepo: {
    findMutationContext: ReturnType<typeof jest.fn>;
    delete: ReturnType<typeof jest.fn>;
    deleteWithdrawal: ReturnType<typeof jest.fn>;
  };
  let mockWithdrawalPolicy: { runAgainstBalance: ReturnType<typeof jest.fn> };
  let mockBudget: { recalculate: ReturnType<typeof jest.fn> };

  beforeEach(async () => {
    mockRepo = {
      findMutationContext: jest.fn().mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        kind: 'expense',
        amount: 50,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      }),
      delete: jest.fn().mockResolvedValue(undefined),
      deleteWithdrawal: jest.fn().mockResolvedValue(undefined),
    };
    mockWithdrawalPolicy = {
      runAgainstBalance: jest
        .fn()
        .mockImplementation((input) => input.write(3)),
    };
    mockBudget = { recalculate: jest.fn().mockResolvedValue(undefined) };

    const module = await Test.createTestingModule({
      providers: [
        RemoveTransactionUseCase,
        { provide: SupabaseTransactionRepository, useValue: mockRepo },
        { provide: RecalculateBudgetBalancesUseCase, useValue: mockBudget },
        {
          provide: SavingsGoalWithdrawalPolicyService,
          useValue: mockWithdrawalPolicy,
        },
        {
          provide: getLoggerToken(RemoveTransactionUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(RemoveTransactionUseCase);
  });

  it('reports a recalculation that fails after the write', async () => {
    mockBudget.recalculate.mockRejectedValueOnce(new Error('DB unreachable'));

    try {
      await useCase.execute('txn-1', mockUser);
      throw new Error('expected to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(BusinessException);
      expect((error as BusinessException).code).toBe(
        'ERR_TRANSACTION_DELETE_FAILED',
      );
    }
  });

  it('should not recalculate when the transaction has no budget_id (PGRST116 path)', async () => {
    mockRepo.findMutationContext.mockResolvedValueOnce(null);

    await useCase.execute('orphan-txn', mockUser);

    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('should refuse an id that is not a movement when the caller requires one', async () => {
    mockRepo.findMutationContext.mockResolvedValueOnce(null);

    const caught = await useCase
      .execute('forecast-id', mockUser, { mustExist: true })
      .catch((error: unknown) => error);

    expect((caught as BusinessException).code).toBe(
      'ERR_TRANSACTION_NOT_FOUND',
    );
    expect(mockRepo.delete).not.toHaveBeenCalled();
    expect(mockRepo.deleteWithdrawal).not.toHaveBeenCalled();
  });

  describe('savings-goal withdrawal (PUL-329)', () => {
    it('should return the stock under the revision, debiting nothing', async () => {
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
