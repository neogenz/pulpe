import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { GetSavingsGoalWithdrawalsUseCase } from './get-savings-goal-withdrawals.use-case';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoalWithdrawal } from 'pulpe-shared';
import { savingsGoalLedger } from '@/test/fixtures/savings-goal-ledger.fixture';
import type { SavingsGoalLedger } from '../domain/savings-goal.entity';

const withdrawal: SavingsGoalWithdrawal = {
  transactionId: '123e4567-e89b-12d3-a456-426614174000',
  budgetId: '123e4567-e89b-12d3-a456-426614174001',
  name: 'Apport travaux',
  transactionDate: '2026-07-15T10:00:00Z',
  amount: 4_500,
};

/** The ledger places each withdrawal on the period of its budget. */
const july = { month: 7, year: 2026 };

const planned = (
  overrides: Partial<SavingsGoalLedger['plannedWithdrawals'][number]> = {},
): SavingsGoalLedger['plannedWithdrawals'][number] => ({
  id: '223e4567-e89b-12d3-a456-426614174010',
  budgetId: '123e4567-e89b-12d3-a456-426614174001',
  name: 'Apport travaux',
  month: 9,
  year: 2026,
  amount: 4_500,
  ...overrides,
});

describe('GetSavingsGoalWithdrawalsUseCase', () => {
  let useCase: GetSavingsGoalWithdrawalsUseCase;
  let mockRepo: { findLedger: ReturnType<typeof jest.fn> };

  const givenLedger = (overrides: Partial<Omit<SavingsGoalLedger, 'goal'>>) =>
    mockRepo.findLedger.mockResolvedValue(
      savingsGoalLedger({
        withdrawals: [{ ...withdrawal, ...july }],
        plannedWithdrawals: [planned()],
        ...overrides,
      }),
    );

  beforeEach(async () => {
    mockRepo = { findLedger: jest.fn() };
    givenLedger({});

    const module = await Test.createTestingModule({
      providers: [
        GetSavingsGoalWithdrawalsUseCase,
        { provide: SupabaseSavingsGoalRepository, useValue: mockRepo },
      ],
    }).compile();

    useCase = module.get(GetSavingsGoalWithdrawalsUseCase);
  });

  it('returns the planned withdrawal immediately, before any realization', async () => {
    givenLedger({ withdrawals: [] });

    const result = await useCase.execute('goal-1');

    expect(result).toEqual({
      withdrawals: [],
      planned: [
        {
          budgetLineId: '223e4567-e89b-12d3-a456-426614174010',
          budgetId: '123e4567-e89b-12d3-a456-426614174001',
          name: 'Apport travaux',
          month: 9,
          year: 2026,
          plannedAmount: 4_500,
          realizedAmount: 0,
          remainingAmount: 4_500,
          status: 'planned',
        },
      ],
      planOnly: [],
    });
    expect(mockRepo.findLedger).toHaveBeenCalledWith('goal-1');
  });

  it('exposes only plan-created linked incomes as plan_linked', async () => {
    givenLedger({
      withdrawals: [],
      plannedWithdrawals: [
        planned({ origin: 'plan_linked' }),
        planned({
          id: '223e4567-e89b-12d3-a456-426614174011',
          name: 'Revenu lié ordinaire',
          month: 10,
          amount: 800,
        }),
      ],
    });

    const result = await useCase.execute('goal-1');

    expect(result.planned[0]?.origin).toBe('plan_linked');
    expect(result.planned[1]?.origin).toBeUndefined();
  });

  it('includes direct plan withdrawals as non-actionable out-of-budget rows', async () => {
    givenLedger({
      planWithdrawals: [
        {
          id: '323e4567-e89b-12d3-a456-426614174099',
          month: 9,
          year: 2026,
          amount: 4_500,
          origin: 'plan',
        },
      ],
    });

    const result = await useCase.execute('goal-1');

    expect(result.planOnly).toEqual([
      {
        planWithdrawalId: '323e4567-e89b-12d3-a456-426614174099',
        name: 'Maison',
        month: 9,
        year: 2026,
        plannedAmount: 4_500,
        origin: 'plan_only',
      },
    ]);
  });

  it('derives partial and total realization from allocated Reals only', async () => {
    givenLedger({
      plannedWithdrawals: [
        planned({ name: 'Partiel' }),
        planned({
          id: '223e4567-e89b-12d3-a456-426614174011',
          name: 'Total',
          month: 10,
          amount: 800,
        }),
      ],
      withdrawals: [
        {
          ...withdrawal,
          ...july,
          budgetLineId: '223e4567-e89b-12d3-a456-426614174010',
          amount: 1_500,
        },
        {
          ...withdrawal,
          ...july,
          transactionId: '123e4567-e89b-12d3-a456-426614174020',
          budgetLineId: '223e4567-e89b-12d3-a456-426614174011',
          amount: 800,
          checkedAt: null,
        },
        {
          ...withdrawal,
          ...july,
          transactionId: '123e4567-e89b-12d3-a456-426614174021',
          budgetLineId: null,
          amount: 200,
        },
      ],
    });

    const result = await useCase.execute('goal-1');

    expect(result.planned).toEqual([
      expect.objectContaining({
        name: 'Partiel',
        realizedAmount: 1_500,
        remainingAmount: 3_000,
        status: 'partially_realized',
      }),
      expect.objectContaining({
        name: 'Total',
        realizedAmount: 800,
        remainingAmount: 0,
        status: 'realized',
      }),
    ]);
    expect(result.withdrawals).toHaveLength(3);
  });

  it('normalizes floating-point residue as fully realized', async () => {
    givenLedger({
      plannedWithdrawals: [planned({ amount: 10.05 })],
      withdrawals: [
        {
          ...withdrawal,
          ...july,
          budgetLineId: '223e4567-e89b-12d3-a456-426614174010',
          amount: 0.01,
        },
        {
          ...withdrawal,
          ...july,
          transactionId: '123e4567-e89b-12d3-a456-426614174020',
          budgetLineId: '223e4567-e89b-12d3-a456-426614174010',
          amount: 10.04,
        },
      ],
    });

    const result = await useCase.execute('goal-1');

    expect(result.planned[0]).toEqual(
      expect.objectContaining({
        remainingAmount: 0,
        status: 'realized',
      }),
    );
    expect(result.planned[0]?.realizedAmount).toBeCloseTo(10.05);
  });

  it('keeps a real one-cent planned remainder', async () => {
    givenLedger({
      plannedWithdrawals: [planned({ amount: 10.05 })],
      withdrawals: [
        {
          ...withdrawal,
          ...july,
          budgetLineId: '223e4567-e89b-12d3-a456-426614174010',
          amount: 10.04,
        },
      ],
    });

    const result = await useCase.execute('goal-1');

    expect(result.planned[0]).toEqual(
      expect.objectContaining({
        remainingAmount: 0.01,
        status: 'partially_realized',
      }),
    );
  });

  it('recomputes after an edit or deletion and ignores pointing state', async () => {
    givenLedger({
      withdrawals: [
        {
          ...withdrawal,
          ...july,
          budgetLineId: '223e4567-e89b-12d3-a456-426614174010',
          amount: 2_000,
          checkedAt: null,
        },
      ],
    });

    const edited = await useCase.execute('goal-1');
    expect(edited.planned[0]).toEqual(
      expect.objectContaining({
        realizedAmount: 2_000,
        remainingAmount: 2_500,
      }),
    );

    givenLedger({ withdrawals: [] });
    const deleted = await useCase.execute('goal-1');
    expect(deleted.planned[0]).toEqual(
      expect.objectContaining({
        realizedAmount: 0,
        remainingAmount: 4_500,
      }),
    );
  });

  it('answers the Real history newest first, without the period of the budget', async () => {
    const older = {
      ...withdrawal,
      transactionId: '123e4567-e89b-12d3-a456-426614174020',
      transactionDate: '2026-07-01T10:00:00Z',
    };
    givenLedger({
      withdrawals: [
        { ...older, ...july },
        { ...withdrawal, ...july },
      ],
    });

    const result = await useCase.execute('goal-1');

    expect(result.withdrawals).toEqual([withdrawal, older]);
  });

  it('answers NOT_FOUND rather than an empty history for a foreign goal', async () => {
    const error = new Error('SAVINGS_GOAL_NOT_FOUND');
    mockRepo.findLedger.mockRejectedValueOnce(error);

    await expect(useCase.execute('foreign')).rejects.toThrow(error);
  });
});
