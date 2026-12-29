import { describe, it, expect, mock } from 'bun:test';
import { ResolveNextMonthBudgetUseCase } from './resolve-next-month-budget.use-case';
import type { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { Budget } from '../domain/budget.entity';
import { aBudget } from '@/test/builders';

function budgetAt(month: number, year: number): Budget {
  return aBudget({ month, year, description: 'Budget', templateId: 'tpl-1' });
}

function build() {
  const mockRepo = {
    fetchBudgetById: mock(),
    fetchBudgetIdByPeriod: mock().mockResolvedValue('budget-next'),
  };
  const useCase = new ResolveNextMonthBudgetUseCase(
    mockRepo as unknown as SupabaseBudgetRepository,
  );
  return { mockRepo, useCase };
}

describe('ResolveNextMonthBudgetUseCase', () => {
  it('resolves the next calendar month within the same year', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.fetchBudgetById.mockResolvedValue(budgetAt(6, 2026));

    const id = await useCase.findNextMonthBudgetId('budget-1', 'user-1');

    expect(mockRepo.fetchBudgetById).toHaveBeenCalledWith('budget-1', 'user-1');
    expect(mockRepo.fetchBudgetIdByPeriod).toHaveBeenCalledWith(7, 2026);
    expect(id).toBe('budget-next');
  });

  it('rolls over December to next January', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.fetchBudgetById.mockResolvedValue(budgetAt(12, 2026));

    await useCase.findNextMonthBudgetId('budget-1', 'user-1');

    expect(mockRepo.fetchBudgetIdByPeriod).toHaveBeenCalledWith(1, 2027);
  });

  it('returns null when the next month has no budget', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.fetchBudgetById.mockResolvedValue(budgetAt(6, 2026));
    mockRepo.fetchBudgetIdByPeriod.mockResolvedValueOnce(null);

    const id = await useCase.findNextMonthBudgetId('budget-1', 'user-1');
    expect(id).toBeNull();
  });
});
