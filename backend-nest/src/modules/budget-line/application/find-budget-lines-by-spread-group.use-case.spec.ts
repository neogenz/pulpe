import { describe, it, expect, mock } from 'bun:test';
import type { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import { FindBudgetLinesBySpreadGroupUseCase } from './find-budget-lines-by-spread-group.use-case';
import type { SpreadOccurrence } from 'pulpe-shared';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const mockUser = createMockAuthenticatedUser();

const occurrence = (month: number): SpreadOccurrence => ({
  budgetLineId: `line-${month}`,
  budgetId: `budget-${month}`,
  month,
  year: 2026,
  name: 'Prime assurance',
  amount: 100,
  consumed: 0,
  transactionCount: 0,
  originalAmount: null,
  originalCurrency: null,
  targetCurrency: null,
  exchangeRate: null,
  kind: 'expense',
  checkedAt: null,
});

function build() {
  const mockRepo = { findBySpreadGroupId: mock() };
  const useCase = new FindBudgetLinesBySpreadGroupUseCase(
    mockRepo as unknown as SupabaseBudgetLineRepository,
    createMockPinoLogger(),
  );
  return { mockRepo, useCase };
}

describe('FindBudgetLinesBySpreadGroupUseCase', () => {
  it('returns the occurrences of an owned spread group', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findBySpreadGroupId.mockResolvedValue([
      occurrence(1),
      occurrence(2),
      occurrence(3),
    ]);

    const result = await useCase.execute('spread-1', mockUser);

    expect(result).toHaveLength(3);
    expect(mockRepo.findBySpreadGroupId).toHaveBeenCalledWith('spread-1');
  });

  it('throws 404 when the group is empty (not found or not owned)', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findBySpreadGroupId.mockResolvedValue([]);

    await expect(useCase.execute('spread-x', mockUser)).rejects.toMatchObject({
      code: 'ERR_BUDGET_LINE_NOT_FOUND',
    });
  });
});
