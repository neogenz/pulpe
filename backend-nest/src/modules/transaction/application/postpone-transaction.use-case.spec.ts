import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { describe, it, expect, mock } from 'bun:test';

import { PostponeTransactionUseCase } from './postpone-transaction.use-case';
import type { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import type { ResolveNextMonthBudgetUseCase } from '@modules/budget/application/resolve-next-month-budget.use-case';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aTransaction } from '@/test/builders';

const SOURCE_BUDGET_ID = 'budget-1';
const TARGET_BUDGET_ID = 'budget-2';

const eligibleTransaction = aTransaction({
  id: 'tx-1',
  budgetId: SOURCE_BUDGET_ID,
  name: 'Restaurant',
  amount: 42,
  transactionDate: '2026-06-20T10:00:00.000Z',
});

const mockUser = createMockAuthenticatedUser();

function build() {
  const mockRepo = {
    findById: mock().mockResolvedValue(eligibleTransaction),
    postpone: mock().mockImplementation(
      async (
        _id: string,
        _source: string,
        targetBudgetId: string,
        shiftedDate: string,
      ) => ({
        ...eligibleTransaction,
        budgetId: targetBudgetId,
        transactionDate: shiftedDate,
      }),
    ),
  };
  const mockLookup = {
    findNextMonthBudgetId: mock().mockResolvedValue(TARGET_BUDGET_ID),
  };
  const mockRecalc = { recalculate: mock().mockResolvedValue(undefined) };
  const useCase = new PostponeTransactionUseCase(
    mockRepo as unknown as SupabaseTransactionRepository,
    mockLookup as unknown as ResolveNextMonthBudgetUseCase,
    mockRecalc as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  return { mockRepo, mockLookup, mockRecalc, useCase };
}

describe('PostponeTransactionUseCase', () => {
  it('moves the transaction and shifts transaction_date by +1 month', async () => {
    const { mockRepo, useCase } = build();

    const result = await useCase.execute('tx-1', mockUser);

    expect(result.sourceBudgetId).toBe(SOURCE_BUDGET_ID);
    expect(result.targetBudgetId).toBe(TARGET_BUDGET_ID);
    // June 20 -> July 20 (same instant, +1 month)
    expect(result.entity.transactionDate).toBe('2026-07-20T10:00:00.000Z');
    expect(mockRepo.postpone).toHaveBeenCalledWith(
      'tx-1',
      SOURCE_BUDGET_ID,
      TARGET_BUDGET_ID,
      '2026-07-20T10:00:00.000Z',
    );
  });

  it('clamps the shifted date at end of month (Jan 31 -> Feb 28)', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findById.mockResolvedValueOnce({
      ...eligibleTransaction,
      transactionDate: '2026-01-31T00:00:00.000Z',
    });

    const result = await useCase.execute('tx-1', mockUser);
    expect(result.entity.transactionDate).toBe('2026-02-28T00:00:00.000Z');
  });

  it('shifts in UTC regardless of host timezone (late-night month boundary)', async () => {
    const { mockRepo, useCase } = build();

    // On a non-UTC host, date-fns addMonths would evaluate this in local time
    // and skip a month; the UTC-pinned shift keeps it deterministic.
    mockRepo.findById.mockResolvedValueOnce({
      ...eligibleTransaction,
      transactionDate: '2026-01-31T23:00:00.000Z',
    });

    const result = await useCase.execute('tx-1', mockUser);
    expect(result.entity.transactionDate).toBe('2026-02-28T23:00:00.000Z');
  });

  it('rolls over from December to January of the next year', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findById.mockResolvedValueOnce({
      ...eligibleTransaction,
      transactionDate: '2026-12-15T10:00:00.000Z',
    });

    const result = await useCase.execute('tx-1', mockUser);
    expect(result.entity.transactionDate).toBe('2027-01-15T10:00:00.000Z');
  });

  it('recalculates BOTH the source and target budgets', async () => {
    const { mockRecalc, useCase } = build();

    await useCase.execute('tx-1', mockUser);

    expect(mockRecalc.recalculate.mock.calls).toEqual([
      [[SOURCE_BUDGET_ID, TARGET_BUDGET_ID]],
    ]);
  });

  it('rejects a checked transaction without mutating', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findById.mockResolvedValueOnce({
      ...eligibleTransaction,
      checkedAt: '2026-06-21T00:00:00.000Z',
    });

    await expect(useCase.execute('tx-1', mockUser)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TRANSACTION_ALREADY_CHECKED.code,
    });
    expect(mockRepo.postpone).not.toHaveBeenCalled();
  });

  it('rejects an allocated transaction (budgetLineId set)', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findById.mockResolvedValueOnce({
      ...eligibleTransaction,
      budgetLineId: 'line-9',
    });

    await expect(useCase.execute('tx-1', mockUser)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TRANSACTION_ALLOCATED.code,
    });
    expect(mockRepo.postpone).not.toHaveBeenCalled();
  });

  it('rejects when the next-month budget does not exist', async () => {
    const { mockRepo, mockLookup, useCase } = build();
    mockLookup.findNextMonthBudgetId.mockResolvedValueOnce(null);

    await expect(useCase.execute('tx-1', mockUser)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TARGET_BUDGET_NOT_FOUND.code,
    });
    expect(mockRepo.postpone).not.toHaveBeenCalled();
  });
});
