import { describe, it, expect, mock } from 'bun:test';
import { ToggleTransactionCheckUseCase } from './toggle-transaction-check.use-case';
import type { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aTransaction } from '@/test/builders';

const mockUser = createMockAuthenticatedUser();

const checkedEntity = aTransaction({
  id: 'txn-1',
  name: 'Restaurant',
  amount: 50,
  transactionDate: '2024-01-15T12:00:00Z',
  checkedAt: '2024-01-16T10:00:00Z',
});

function build() {
  const mockRepo = {
    toggleCheck: mock().mockResolvedValue(checkedEntity),
  };
  const useCase = new ToggleTransactionCheckUseCase(
    mockRepo as unknown as SupabaseTransactionRepository,
    createMockPinoLogger(),
  );
  return { mockRepo, useCase };
}

describe('ToggleTransactionCheckUseCase', () => {
  // Checking is for the reconciliation only: it never moves a balance.
  it('toggles the check in one call and nothing else', async () => {
    const { mockRepo, useCase } = build();

    const result = await useCase.execute('txn-1', mockUser);

    expect(result).toEqual(checkedEntity);
    expect(mockRepo.toggleCheck).toHaveBeenCalledWith('txn-1');
    expect(mockRepo.toggleCheck).toHaveBeenCalledTimes(1);
  });
});
