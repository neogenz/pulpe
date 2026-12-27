import { describe, it, expect, mock } from 'bun:test';
import { UpdateTransactionUseCase } from './update-transaction.use-case';
import type { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import type { SavingsGoalWithdrawalPolicyService } from '@modules/savings-goal/application/savings-goal-withdrawal-policy.service';
import type { CurrencyService } from '@modules/currency/currency.service';
import type { TransactionUpdate } from 'pulpe-shared';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aTransaction } from '@/test/builders';

const mockUser = createMockAuthenticatedUser();

const mockEntity = aTransaction({
  id: 'txn-1',
  amount: 50,
  name: 'Restaurant',
  transactionDate: '2024-01-15T12:00:00Z',
});

const CHANTIER_ID = '123e4567-e89b-42d3-a456-000000000007';
const ARCHIVED_ID = '123e4567-e89b-42d3-a456-000000000008';
const OTHER_CHANTIER_ID = '123e4567-e89b-42d3-a456-000000000009';

const dto: TransactionUpdate = { amount: 75 };

function build() {
  const mockRepo = {
    update: mock().mockResolvedValue(mockEntity),
    updateWithdrawal: mock().mockResolvedValue(mockEntity),
    findMutationContext: mock().mockResolvedValue({
      budgetId: 'budget-1',
      budgetLineId: null,
      accountId: null,
      assetId: null,
      kind: 'expense',
      amount: 50,
      sourceSavingsGoalId: null,
      sourceSavingsGoalName: null,
    }),
    fetchBudgetLineForAllocation: mock().mockResolvedValue(null),
  };
  const mockWithdrawalPolicy = {
    runAgainstBalance: mock().mockImplementation((input) => input.write(7)),
  };
  const mockCurrency = {
    overrideExchangeRate: mock().mockImplementation((dto) => dto),
  };
  const mockBudget = { recalculate: mock().mockResolvedValue(undefined) };
  const useCase = new UpdateTransactionUseCase(
    mockRepo as unknown as SupabaseTransactionRepository,
    mockCurrency as unknown as CurrencyService,
    mockBudget as unknown as RecalculateBudgetBalancesUseCase,
    mockWithdrawalPolicy as unknown as SavingsGoalWithdrawalPolicyService,
    {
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
          { id: OTHER_CHANTIER_ID, separatedFromBudget: true },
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
    } as unknown as SupabaseUserRepository,
    createMockPinoLogger(),
  );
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
  const asActiveWithdrawal = (amount: number): void => {
    mockRepo.findMutationContext.mockResolvedValue({
      budgetId: 'budget-1',
      budgetLineId: null,
      kind: 'income',
      amount,
      sourceSavingsGoalId: 'goal-1',
      sourceSavingsGoalName: 'Maison',
    });
  };
  return {
    mockRepo,
    mockWithdrawalPolicy,
    mockCurrency,
    mockBudget,
    useCase,
    allocated,
    asActiveWithdrawal,
  };
}

describe('UpdateTransactionUseCase', () => {
  it('reports a recalculation that fails after the write', async () => {
    const { mockBudget, useCase } = build();

    mockBudget.recalculate.mockRejectedValueOnce(new Error('DB unreachable'));

    await expect(useCase.execute('txn-1', dto, mockUser)).rejects.toMatchObject(
      { code: 'ERR_TRANSACTION_UPDATE_FAILED' },
    );
  });

  it('should override exchange rate before calling repo.update', async () => {
    const { mockRepo, mockCurrency, useCase } = build();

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
    const { mockRepo, useCase } = build();

    const partial: TransactionUpdate = { name: 'Brunch', amount: 42 };

    await useCase.execute('txn-1', partial, mockUser);

    const patch = mockRepo.update.mock.calls[0][1];
    expect(patch).toEqual({ name: 'Brunch', amount: 42 });
    expect(patch).not.toHaveProperty('kind');
    expect(patch).not.toHaveProperty('transactionDate');
  });

  it('should reject a negative amount via invariants (no repo call)', async () => {
    const { mockRepo, mockBudget, useCase } = build();

    await expect(
      useCase.execute('txn-1', { amount: -5 }, mockUser),
    ).rejects.toMatchObject({ code: 'ERR_TRANSACTION_VALIDATION_FAILED' });
    expect(mockRepo.update).not.toHaveBeenCalled();
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('should propagate repo.update errors without recalculation', async () => {
    const { mockRepo, mockBudget, useCase } = build();

    const repoError = new Error('row not found');
    mockRepo.update.mockRejectedValueOnce(repoError);

    await expect(useCase.execute('txn-1', dto, mockUser)).rejects.toThrow(
      repoError,
    );
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('should return the updated entity from the repository', async () => {
    const { mockRepo, mockBudget, useCase } = build();

    const result = await useCase.execute('txn-1', dto, mockUser);

    expect(result).toEqual(mockEntity);
    expect(mockRepo.update).toHaveBeenCalledTimes(1);
    expect(mockBudget.recalculate).toHaveBeenCalledWith([mockEntity.budgetId]);
  });

  describe('kind of an allocated movement', () => {
    it('should refuse a kind that differs from the forecast, writing nothing', async () => {
      const { mockRepo, useCase, allocated } = build();

      allocated('expense');

      await expect(
        useCase.execute('txn-1', { kind: 'income' }, mockUser),
      ).rejects.toMatchObject({ code: 'ERR_TRANSACTION_VALIDATION_FAILED' });
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('should refuse a kind change when the forecast cannot be read, writing nothing', async () => {
      const { mockRepo, useCase, allocated } = build();

      allocated('expense');
      mockRepo.fetchBudgetLineForAllocation.mockResolvedValue(null);

      await expect(
        useCase.execute('txn-1', { kind: 'income' }, mockUser),
      ).rejects.toMatchObject({ code: 'ERR_BUDGET_LINE_NOT_FOUND' });
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('should let a drifted movement return to its forecast kind', async () => {
      const { mockRepo, useCase, allocated } = build();

      allocated('income');

      await useCase.execute('txn-1', { kind: 'expense' }, mockUser);

      expect(mockRepo.update).toHaveBeenCalledTimes(1);
    });

    it('should not look the forecast up when the kind is unchanged', async () => {
      const { mockRepo, useCase, allocated } = build();

      allocated('expense');

      await useCase.execute('txn-1', { kind: 'expense', amount: 60 }, mockUser);

      expect(mockRepo.fetchBudgetLineForAllocation).not.toHaveBeenCalled();
    });

    it('should change the kind of a free movement without any lookup', async () => {
      const { mockRepo, useCase } = build();

      await useCase.execute('txn-1', { kind: 'income' }, mockUser);

      expect(mockRepo.fetchBudgetLineForAllocation).not.toHaveBeenCalled();
      expect(mockRepo.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('savings-goal withdrawal (PUL-329)', () => {
    it('should give the previous amount back before arbitrating the new one', async () => {
      const { mockRepo, mockWithdrawalPolicy, useCase, asActiveWithdrawal } =
        build();

      asActiveWithdrawal(4500);

      await useCase.execute('txn-1', { amount: 3500 }, mockUser);

      const [input] = mockWithdrawalPolicy.runAgainstBalance.mock.calls[0];
      expect(input.goalId).toBe('goal-1');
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
      const { mockWithdrawalPolicy, useCase, asActiveWithdrawal } = build();

      asActiveWithdrawal(4500);

      await useCase.execute('txn-1', { name: 'Apport cuisine' }, mockUser);

      const [input] = mockWithdrawalPolicy.runAgainstBalance.mock.calls[0];
      expect(input.debit).toBe(4500);
      expect(input.creditBack).toBe(4500);
    });

    it('should refuse to change the kind of a goal-sourced income', async () => {
      const { mockRepo, mockWithdrawalPolicy, useCase, asActiveWithdrawal } =
        build();

      asActiveWithdrawal(4500);

      await expect(
        useCase.execute('txn-1', { kind: 'expense' }, mockUser),
      ).rejects.toMatchObject({
        code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID',
      });
      expect(mockWithdrawalPolicy.runAgainstBalance).not.toHaveBeenCalled();
      expect(mockRepo.updateWithdrawal).not.toHaveBeenCalled();
    });

    it('should edit a broken link freely, with no balance to check', async () => {
      const { mockRepo, mockWithdrawalPolicy, useCase } = build();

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

    it('moves a broken link that still holds a counterpart to a separated account', async () => {
      const { mockRepo, useCase } = build();

      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        accountId: null,
        // Two separated accounts would be refused, and no edit can clear this one.
        assetId: OTHER_CHANTIER_ID,
        kind: 'income',
        amount: 4500,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: 'Maison',
      });

      await useCase.execute('txn-1', { accountId: CHANTIER_ID }, mockUser);

      expect(mockRepo.update.mock.calls[0][1]).toEqual({
        accountId: CHANTIER_ID,
      });
    });

    it('should still forbid a kind change on a broken link', async () => {
      const { mockRepo, useCase } = build();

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
      ).rejects.toMatchObject({
        code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID',
      });
      expect(mockRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('account of the movement (PUL-378)', () => {
    const revolutId = '123e4567-e89b-42d3-a456-000000000002';

    it('CA11: moves a free movement to another account (Restaurant to Revolut)', async () => {
      const { mockRepo, useCase } = build();

      await useCase.execute('txn-1', { accountId: revolutId }, mockUser);

      expect(mockRepo.update.mock.calls[0][1]).toEqual({
        accountId: revolutId,
      });
    });

    it('PUL-388: accepts a separated account, refuses an archived one being set', async () => {
      const { mockRepo, useCase } = build();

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
      const { mockRepo, useCase } = build();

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
      const { mockRepo, useCase } = build();

      await useCase.execute('txn-1', { accountId: null }, mockUser);

      expect(mockRepo.update.mock.calls[0][1]).toEqual({ accountId: null });
    });

    it('CA26: an update without the account keeps it, without tags', async () => {
      const { mockRepo, useCase } = build();

      await useCase.execute('txn-1', { amount: 90 }, mockUser);

      expect(mockRepo.update.mock.calls[0][1]).not.toHaveProperty('accountId');
    });

    it('CA26: an update without the account keeps it, with tags', async () => {
      const { mockRepo, useCase } = build();

      await useCase.execute(
        'txn-1',
        { amount: 90, tagIds: ['123e4567-e89b-42d3-a456-000000000003'] },
        mockUser,
      );

      expect(mockRepo.update.mock.calls[0][1]).not.toHaveProperty('accountId');
    });

    it('CA4: ignores an account sent for a movement allocated to a prévision', async () => {
      const { mockRepo, useCase } = build();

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

    it('refuses an archived counterpart, before asking for an exchange rate', async () => {
      const { mockRepo, mockCurrency, useCase } = build();

      mockRepo.findMutationContext.mockResolvedValue({
        budgetId: 'budget-1',
        budgetLineId: null,
        accountId: budgetAccountId,
        assetId: null,
        kind: 'income',
        amount: 2000,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });

      await expect(
        useCase.execute('txn-1', { assetId: ARCHIVED_ID }, mockUser),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockCurrency.overrideExchangeRate).not.toHaveBeenCalled();
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('updates and clears assetId on a free income already carrying one', async () => {
      const { mockRepo, useCase } = build();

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
      const { mockRepo, useCase } = build();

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
      const { mockRepo, useCase } = build();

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
      const { mockRepo, useCase } = build();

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
