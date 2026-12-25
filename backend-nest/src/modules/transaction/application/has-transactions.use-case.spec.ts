import { describe, it, expect, mock } from 'bun:test';
import { HasTransactionsUseCase } from './has-transactions.use-case';
import type { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const mockUser = createMockAuthenticatedUser();

function build() {
  const mockRepo = { hasAnyTransaction: mock() };
  const useCase = new HasTransactionsUseCase(
    mockRepo as unknown as SupabaseTransactionRepository,
    createMockPinoLogger(),
  );
  return { mockRepo, useCase };
}

describe('HasTransactionsUseCase', () => {
  it('should report an account that has recorded a transaction', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.hasAnyTransaction.mockResolvedValue(true);

    expect(await useCase.execute(mockUser)).toBe(true);
  });

  it('should report an account that has recorded nothing yet', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.hasAnyTransaction.mockResolvedValue(false);

    expect(await useCase.execute(mockUser)).toBe(false);
  });
});
