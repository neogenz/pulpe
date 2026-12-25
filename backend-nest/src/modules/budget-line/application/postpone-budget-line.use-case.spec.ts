import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { describe, it, expect, mock } from 'bun:test';

import { PostponeBudgetLineUseCase } from './postpone-budget-line.use-case';
import type { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import type { ResolveNextMonthBudgetUseCase } from '@modules/budget/application/resolve-next-month-budget.use-case';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { BudgetLine } from '../domain/budget-line.entity';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aBudgetLine } from '@/test/builders';

const SOURCE_BUDGET_ID = 'budget-1';
const TARGET_BUDGET_ID = 'budget-2';

const eligibleLine = aBudgetLine({
  budgetId: SOURCE_BUDGET_ID,
  templateLineId: 'tpl-1',
  name: 'Cadeau anniversaire',
  amount: 80,
});

const postponedLine: BudgetLine = {
  ...eligibleLine,
  budgetId: TARGET_BUDGET_ID,
  templateLineId: null,
  isManuallyAdjusted: true,
};

const mockUser = createMockAuthenticatedUser();

function build() {
  const mockRepo = {
    findById: mock().mockResolvedValue(eligibleLine),
    hasAllocatedTransactions: mock().mockResolvedValue(false),
    postpone: mock().mockResolvedValue(postponedLine),
  };
  const mockLookup = {
    findNextMonthBudgetId: mock().mockResolvedValue(TARGET_BUDGET_ID),
  };
  const mockRecalc = { recalculate: mock().mockResolvedValue(undefined) };
  const useCase = new PostponeBudgetLineUseCase(
    mockRepo as unknown as SupabaseBudgetLineRepository,
    mockLookup as unknown as ResolveNextMonthBudgetUseCase,
    mockRecalc as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  return { mockRepo, mockLookup, mockRecalc, useCase };
}

describe('PostponeBudgetLineUseCase', () => {
  it('moves an eligible line and returns both impacted budget ids', async () => {
    const { mockRepo, useCase } = build();

    const result = await useCase.execute('line-1', mockUser);

    expect(result).toEqual({
      entity: postponedLine,
      sourceBudgetId: SOURCE_BUDGET_ID,
      targetBudgetId: TARGET_BUDGET_ID,
    });
    expect(mockRepo.postpone).toHaveBeenCalledWith(
      'line-1',
      SOURCE_BUDGET_ID,
      TARGET_BUDGET_ID,
    );
  });

  it('recalculates BOTH the source and target budgets', async () => {
    const { mockRecalc, useCase } = build();

    await useCase.execute('line-1', mockUser);

    expect(mockRecalc.recalculate.mock.calls).toEqual([
      [[SOURCE_BUDGET_ID, TARGET_BUDGET_ID]],
    ]);
  });

  it('rejects a checked line without mutating', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findById.mockResolvedValueOnce({
      ...eligibleLine,
      checkedAt: '2026-06-10T00:00:00.000Z',
    });

    await expect(useCase.execute('line-1', mockUser)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_CHECKED.code,
    });
    expect(mockRepo.postpone).not.toHaveBeenCalled();
  });

  it('rejects a recurring (fixed) line', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findById.mockResolvedValueOnce({
      ...eligibleLine,
      recurrence: 'fixed',
    });

    await expect(useCase.execute('line-1', mockUser)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.BUDGET_LINE_NOT_POSTPONABLE.code,
    });
    expect(mockRepo.postpone).not.toHaveBeenCalled();
  });

  it('rejects a spread occurrence (carries a spreadGroupId)', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findById.mockResolvedValueOnce({
      ...eligibleLine,
      spreadGroupId: 'grp-1',
      savingsWithdrawalGroupId: null,
    });

    await expect(useCase.execute('line-1', mockUser)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.BUDGET_LINE_NOT_POSTPONABLE.code,
    });
    expect(mockRepo.postpone).not.toHaveBeenCalled();
  });

  it('rejects a line carrying allocated transactions', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.hasAllocatedTransactions.mockResolvedValueOnce(true);

    await expect(useCase.execute('line-1', mockUser)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.BUDGET_LINE_HAS_TRANSACTIONS.code,
    });
    expect(mockRepo.postpone).not.toHaveBeenCalled();
  });

  it('rejects when the next-month budget does not exist', async () => {
    const { mockRepo, mockLookup, useCase } = build();
    mockLookup.findNextMonthBudgetId.mockResolvedValueOnce(null);

    await expect(useCase.execute('line-1', mockUser)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TARGET_BUDGET_NOT_FOUND.code,
    });
    expect(mockRepo.postpone).not.toHaveBeenCalled();
  });
});
