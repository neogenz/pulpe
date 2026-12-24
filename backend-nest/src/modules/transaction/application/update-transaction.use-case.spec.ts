import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { Buffer } from 'node:buffer';
import { UpdateTransactionUseCase } from './update-transaction.use-case';
import { TRANSACTION_REPOSITORY } from '../domain/ports/transaction-repository.port';
import { USER_REPOSITORY } from '@modules/user/domain/ports/user-repository.port';
import { CacheService } from '@modules/cache/cache.service';
import { CurrencyService } from '@modules/currency/currency.service';
import { BUDGET_RECALCULATION_PORT } from '@modules/budget/domain/ports/budget-recalculation.port';
import { SAVINGS_GOAL_WITHDRAWAL_POLICY } from '@modules/savings-goal/domain/ports/savings-goal-withdrawal-policy.port';
import { BusinessException } from '@common/exceptions/business.exception';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { Transaction } from '../domain/transaction.entity';
import type { TransactionUpdate } from 'pulpe-shared';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const mockEntity: Transaction = {
  id: 'txn-1',
  budgetId: 'budget-1',
  budgetLineId: null,
  accountId: null,
  assetId: null,
  amount: 50,
  name: 'Restaurant',
  kind: 'expense',
  transactionDate: '2024-01-15T12:00:00Z',
  tagIds: [],
  checkedAt: null,
  createdAt: '2024-01-15T12:00:00Z',
  updatedAt: '2024-01-15T12:00:00Z',
  originalAmount: null,
  originalCurrency: null,
  targetCurrency: null,
  exchangeRate: null,
  sourceSavingsGoalId: null,
  sourceSavingsGoalName: null,
};

const CHANTIER_ID = '123e4567-e89b-42d3-a456-000000000007';
const ARCHIVED_ID = '123e4567-e89b-42d3-a456-000000000008';

describe('UpdateTransactionUseCase — cache invalidation ordering (R1)', () => {
  let useCase: UpdateTransactionUseCase;
  let mockRepo: {
    update: ReturnType<typeof jest.fn>;
    updateWithdrawal: ReturnType<typeof jest.fn>;
    findMutationContext: ReturnType<typeof jest.fn>;
    fetchBudgetLineForAllocation: ReturnType<typeof jest.fn>;
  };
  let mockWithdrawalPolicy: { runAgainstBalance: ReturnType<typeof jest.fn> };
  let mockCache: { invalidateForUser: ReturnType<typeof jest.fn> };
  let mockCurrency: { overrideExchangeRate: ReturnType<typeof jest.fn> };
  let mockBudget: { recalculate: ReturnType<typeof jest.fn> };

  beforeEach(async () => {
    mockRepo = {
      update: jest.fn().mockResolvedValue(mockEntity),
      updateWithdrawal: jest.fn().mockResolvedValue(mockEntity),
      findMutationContext: jest.fn().mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        accountId: null,
        assetId: null,
        kind: 'expense',
        amount: 50,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      }),
      fetchBudgetLineForAllocation: jest.fn().mockResolvedValue(null),
    };
    mockWithdrawalPolicy = {
      runAgainstBalance: jest
        .fn()
        .mockImplementation((input) => input.write(7)),
    };
    mockCache = { invalidateForUser: jest.fn().mockResolvedValue(undefined) };
    mockCurrency = {
      overrideExchangeRate: jest.fn().mockImplementation((dto) => dto),
    };
    mockBudget = { recalculate: jest.fn().mockResolvedValue(undefined) };

    const module = await Test.createTestingModule({
      providers: [
        UpdateTransactionUseCase,
        { provide: TRANSACTION_REPOSITORY, useValue: mockRepo },
        { provide: CacheService, useValue: mockCache },
        { provide: CurrencyService, useValue: mockCurrency },
        { provide: BUDGET_RECALCULATION_PORT, useValue: mockBudget },
        {
          provide: USER_REPOSITORY,
          useValue: {
            findSideAccounts: async () =>
              [
                {
                  id: '123e4567-e89b-42d3-a456-000000000001',
                  separatedFromBudget: false,
                },
                {
                  id: '123e4567-e89b-42d3-a456-000000000002',
                  separatedFromBudget: false,
                },
                { id: CHANTIER_ID, separatedFromBudget: true },
                {
                  id: ARCHIVED_ID,
                  separatedFromBudget: false,
                  archivedAt: '2026-10-01T00:00:00.000Z',
                },
              ].map((account) => ({
                direction: 'own',
                archivedAt: null,
                ...account,
              })),
          },
        },
        {
          provide: SAVINGS_GOAL_WITHDRAWAL_POLICY,
          useValue: mockWithdrawalPolicy,
        },
        {
          provide: getLoggerToken(UpdateTransactionUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(UpdateTransactionUseCase);
  });

  const dto: TransactionUpdate = { amount: 75 };

  it('should invalidate cache BEFORE recalc — proven by call order', async () => {
    const callOrder: string[] = [];
    mockCache.invalidateForUser.mockImplementationOnce(async () => {
      callOrder.push('invalidate');
    });
    mockBudget.recalculate.mockImplementationOnce(async () => {
      callOrder.push('recalculate');
    });

    await useCase.execute('txn-1', dto, mockUser);

    expect(callOrder).toEqual(['invalidate', 'recalculate']);
  });

  it('should still invalidate cache when recalc throws (no stale 30s window)', async () => {
    mockBudget.recalculate.mockRejectedValueOnce(new Error('DB unreachable'));

    try {
      await useCase.execute('txn-1', dto, mockUser);
      throw new Error('expected to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(BusinessException);
      expect((error as BusinessException).code).toBe(
        'ERR_TRANSACTION_UPDATE_FAILED',
      );
    }

    expect(mockCache.invalidateForUser).toHaveBeenCalledWith(mockUser.id);
  });

  it('should override exchange rate before calling repo.update', async () => {
    const callOrder: string[] = [];
    mockCurrency.overrideExchangeRate.mockImplementationOnce(async (d) => {
      callOrder.push('currency');
      return d;
    });
    mockRepo.update.mockImplementationOnce(async () => {
      callOrder.push('repo');
      return mockEntity;
    });

    await useCase.execute('txn-1', dto, mockUser);

    expect(callOrder).toEqual(['currency', 'repo']);
  });

  it('should build a partial patch — only updated fields reach the repo', async () => {
    const partial: TransactionUpdate = { name: 'Brunch', amount: 42 };

    await useCase.execute('txn-1', partial, mockUser);

    const patch = mockRepo.update.mock.calls[0][1];
    expect(patch).toEqual({ name: 'Brunch', amount: 42 });
    expect(patch).not.toHaveProperty('kind');
    expect(patch).not.toHaveProperty('transactionDate');
  });

  it('should reject a negative amount via invariants (no repo call)', async () => {
    await expect(
      useCase.execute('txn-1', { amount: -5 }, mockUser),
    ).rejects.toThrow(BusinessException);
    expect(mockRepo.update).not.toHaveBeenCalled();
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('should propagate repo.update errors without recalculation', async () => {
    const repoError = new Error('row not found');
    mockRepo.update.mockRejectedValueOnce(repoError);

    await expect(useCase.execute('txn-1', dto, mockUser)).rejects.toThrow(
      repoError,
    );
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
    expect(mockCache.invalidateForUser).not.toHaveBeenCalled();
  });

  it('should return the updated entity from the repository', async () => {
    const result = await useCase.execute('txn-1', dto, mockUser);

    expect(result).toEqual(mockEntity);
    expect(mockRepo.update).toHaveBeenCalledTimes(1);
    expect(mockBudget.recalculate).toHaveBeenCalledWith(mockEntity.budgetId);
  });

  describe('kind of an allocated movement', () => {
    const allocated = (kind: 'income' | 'expense') => {
      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: 'line-1',
        kind,
        amount: 50,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });
      mockRepo.fetchBudgetLineForAllocation.mockResolvedValue({
        id: 'line-1',
        budgetId: 'budget-1',
        kind: 'expense',
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });
    };

    it('should refuse a kind that differs from the forecast, writing nothing', async () => {
      allocated('expense');

      const caught = await useCase
        .execute('txn-1', { kind: 'income' }, mockUser)
        .catch((error: unknown) => error);

      expect((caught as BusinessException).code).toBe(
        'ERR_TRANSACTION_VALIDATION_FAILED',
      );
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('should refuse a kind change when the forecast cannot be read, writing nothing', async () => {
      allocated('expense');
      mockRepo.fetchBudgetLineForAllocation.mockResolvedValue(null);

      const caught = await useCase
        .execute('txn-1', { kind: 'income' }, mockUser)
        .catch((error: unknown) => error);

      expect((caught as BusinessException).code).toBe(
        'ERR_BUDGET_LINE_NOT_FOUND',
      );
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('should let a drifted movement return to its forecast kind', async () => {
      allocated('income');

      await useCase.execute('txn-1', { kind: 'expense' }, mockUser);

      expect(mockRepo.update).toHaveBeenCalledTimes(1);
    });

    it('should not look the forecast up when the kind is unchanged', async () => {
      allocated('expense');

      await useCase.execute('txn-1', { kind: 'expense', amount: 60 }, mockUser);

      expect(mockRepo.fetchBudgetLineForAllocation).not.toHaveBeenCalled();
    });

    it('should change the kind of a free movement without any lookup', async () => {
      await useCase.execute('txn-1', { kind: 'income' }, mockUser);

      expect(mockRepo.fetchBudgetLineForAllocation).not.toHaveBeenCalled();
      expect(mockRepo.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('savings-goal withdrawal (PUL-329)', () => {
    const goalId = 'goal-1';

    const asActiveWithdrawal = (amount: number): void => {
      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        kind: 'income',
        amount,
        sourceSavingsGoalId: goalId,
        sourceSavingsGoalName: 'Maison',
      });
    };

    it('should give the previous amount back before arbitrating the new one', async () => {
      asActiveWithdrawal(4500);

      await useCase.execute('txn-1', { amount: 3500 }, mockUser);

      const [input] = mockWithdrawalPolicy.runAgainstBalance.mock.calls[0];
      expect(input.goalId).toBe(goalId);
      expect(input.debit).toBe(3500);
      expect(input.creditBack).toBe(4500);
      expect(mockRepo.updateWithdrawal).toHaveBeenCalledWith(
        'txn-1',
        { amount: 3500 },
        7,
      );
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('should keep an amount-less edit under the revision, stock unchanged', async () => {
      asActiveWithdrawal(4500);

      await useCase.execute('txn-1', { name: 'Apport cuisine' }, mockUser);

      const [input] = mockWithdrawalPolicy.runAgainstBalance.mock.calls[0];
      expect(input.debit).toBe(4500);
      expect(input.creditBack).toBe(4500);
    });

    it('should refuse to change the kind of a goal-sourced income', async () => {
      asActiveWithdrawal(4500);

      const caught = await useCase
        .execute('txn-1', { kind: 'expense' }, mockUser)
        .catch((error: unknown) => error);

      expect((caught as BusinessException).code).toBe(
        'ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID',
      );
      expect(mockWithdrawalPolicy.runAgainstBalance).not.toHaveBeenCalled();
      expect(mockRepo.updateWithdrawal).not.toHaveBeenCalled();
    });

    it('should edit a broken link freely, with no balance to check', async () => {
      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        kind: 'income',
        amount: 4500,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: 'Maison',
      });

      await useCase.execute('txn-1', { amount: 3500 }, mockUser);

      expect(mockWithdrawalPolicy.runAgainstBalance).not.toHaveBeenCalled();
      expect(mockRepo.update).toHaveBeenCalledTimes(1);
    });

    it('should still forbid a kind change on a broken link', async () => {
      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        kind: 'income',
        amount: 4500,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: 'Maison',
      });

      await expect(
        useCase.execute('txn-1', { kind: 'saving' }, mockUser),
      ).rejects.toThrow(BusinessException);
      expect(mockRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('account of the movement (PUL-378)', () => {
    const revolutId = '123e4567-e89b-42d3-a456-000000000002';

    it('CA11: moves a free movement to another account (Restaurant to Revolut)', async () => {
      await useCase.execute('txn-1', { accountId: revolutId }, mockUser);

      expect(mockRepo.update.mock.calls[0][1]).toEqual({
        accountId: revolutId,
      });
    });

    it('PUL-388: accepts a separated account, refuses an archived one being set', async () => {
      await useCase.execute('txn-1', { accountId: CHANTIER_ID }, mockUser);
      expect(mockRepo.update.mock.calls[0][1]).toEqual({
        accountId: CHANTIER_ID,
      });

      await expect(
        useCase.execute('txn-1', { accountId: ARCHIVED_ID }, mockUser),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.update).toHaveBeenCalledTimes(1);
    });

    it('PUL-388: keeps an archived account the movement already holds', async () => {
      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        accountId: ARCHIVED_ID,
        kind: 'expense',
        amount: 50,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });

      await useCase.execute('txn-1', { accountId: ARCHIVED_ID }, mockUser);

      expect(mockRepo.update.mock.calls[0][1]).toEqual({
        accountId: ARCHIVED_ID,
      });
    });

    it('clears the account with an explicit null', async () => {
      await useCase.execute('txn-1', { accountId: null }, mockUser);

      expect(mockRepo.update.mock.calls[0][1]).toEqual({ accountId: null });
    });

    it('CA26: an update without the account keeps it, without tags', async () => {
      await useCase.execute('txn-1', { amount: 90 }, mockUser);

      expect(mockRepo.update.mock.calls[0][1]).not.toHaveProperty('accountId');
    });

    it('CA26: an update without the account keeps it, with tags', async () => {
      await useCase.execute(
        'txn-1',
        { amount: 90, tagIds: ['123e4567-e89b-42d3-a456-000000000003'] },
        mockUser,
      );

      expect(mockRepo.update.mock.calls[0][1]).not.toHaveProperty('accountId');
    });

    it('CA4: ignores an account sent for a movement allocated to a prévision', async () => {
      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: 'line-courses',
        accountId: null,
        assetId: null,
        kind: 'expense',
        amount: 120,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });

      await useCase.execute(
        'txn-1',
        { name: 'Courses Migros', accountId: revolutId },
        mockUser,
      );

      expect(mockRepo.update.mock.calls[0][1]).toEqual({
        name: 'Courses Migros',
      });
    });
  });

  describe('counterpart assetId (PUL-396)', () => {
    const budgetAccountId = '123e4567-e89b-42d3-a456-000000000001';
    const otherBudgetAccountId = '123e4567-e89b-42d3-a456-000000000002';

    it('updates and clears assetId on a free income already carrying one', async () => {
      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        accountId: budgetAccountId,
        assetId: CHANTIER_ID,
        kind: 'income',
        amount: 2000,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });

      await useCase.execute(
        'txn-1',
        { assetId: otherBudgetAccountId },
        mockUser,
      );
      expect(mockRepo.update.mock.calls[0][1]).toEqual({
        assetId: otherBudgetAccountId,
      });

      await useCase.execute('txn-1', { assetId: null }, mockUser);
      expect(mockRepo.update.mock.calls[1][1]).toEqual({ assetId: null });
    });

    it('clears assetId when kind changes without an explicit assetId', async () => {
      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        accountId: budgetAccountId,
        assetId: CHANTIER_ID,
        kind: 'income',
        amount: 2000,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });

      await useCase.execute('txn-1', { kind: 'expense' }, mockUser);
      expect(mockRepo.update.mock.calls[0][1]).toEqual({
        kind: 'expense',
        assetId: null,
      });
    });

    it('ignores assetId on an allocated transaction', async () => {
      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: 'line-1',
        accountId: null,
        assetId: null,
        kind: 'expense',
        amount: 50,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });

      await useCase.execute(
        'txn-1',
        { name: 'Updated', assetId: CHANTIER_ID },
        mockUser,
      );

      expect(mockRepo.update.mock.calls[0][1]).toEqual({ name: 'Updated' });
    });

    it('rejects non-null assetId on a savings-goal withdrawal and omits assetId from withdrawal patch', async () => {
      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        accountId: budgetAccountId,
        assetId: null,
        kind: 'income',
        amount: 500,
        sourceSavingsGoalId: 'goal-1',
        sourceSavingsGoalName: 'Vacances',
      });

      await expect(
        useCase.execute('txn-1', { assetId: CHANTIER_ID }, mockUser),
      ).rejects.toMatchObject({
        code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID',
      });
      expect(mockRepo.updateWithdrawal).not.toHaveBeenCalled();

      await useCase.execute(
        'txn-1',
        { name: 'Retrait vacances', assetId: null },
        mockUser,
      );
      expect(mockRepo.updateWithdrawal.mock.calls[0][1]).toEqual({
        name: 'Retrait vacances',
      });
      expect(mockRepo.updateWithdrawal.mock.calls[0][1]).not.toHaveProperty(
        'assetId',
      );
    });
  });
});
