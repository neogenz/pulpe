import { describe, it, expect, mock } from 'bun:test';
import { CheckTransactionsUseCase } from './check-transactions.use-case';
import type { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const mockTransactions: Omit<Transaction, 'tagIds'>[] = [
  {
    id: 'transaction-1',
    budgetId: 'budget-1',
    budgetLineId: 'line-1',
    name: 'Courses',
    amount: 75,
    accountId: null,
    assetId: null,
    sourceSavingsGoalId: null,
    sourceSavingsGoalName: null,
    kind: 'expense',
    transactionDate: '2026-01-01',
    checkedAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const mockUser = createMockAuthenticatedUser();

function build() {
  const callOrder: string[] = [];
  const mockRepo = {
    validateAccess: mock().mockImplementation(async () => {
      callOrder.push('validateAccess');
    }),
    checkUncheckedTransactionsRpc: mock().mockImplementation(async () => {
      callOrder.push('checkUncheckedTransactionsRpc');
      return mockTransactions;
    }),
  };
  const useCase = new CheckTransactionsUseCase(
    mockRepo as unknown as SupabaseBudgetLineRepository,
    createMockPinoLogger(),
  );
  return { callOrder, mockRepo, useCase };
}

describe('CheckTransactionsUseCase', () => {
  it('should validate access before checking transactions via rpc', async () => {
    const { callOrder, mockRepo, useCase } = build();

    const result = await useCase.execute('line-1', mockUser);

    expect(result).toEqual(mockTransactions);
    expect(mockRepo.validateAccess).toHaveBeenCalledWith('line-1', mockUser.id);
    expect(callOrder).toEqual([
      'validateAccess',
      'checkUncheckedTransactionsRpc',
    ]);
  });

  it('should not call rpc when access validation fails', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.validateAccess.mockRejectedValueOnce(new Error('Access denied'));

    await expect(useCase.execute('line-1', mockUser)).rejects.toThrow(
      'Access denied',
    );

    expect(mockRepo.checkUncheckedTransactionsRpc).not.toHaveBeenCalled();
  });
});
