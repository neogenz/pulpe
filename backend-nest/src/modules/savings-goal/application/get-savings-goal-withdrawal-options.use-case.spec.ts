import { describe, it, expect, mock } from 'bun:test';
import { GetSavingsGoalWithdrawalOptionsUseCase } from './get-savings-goal-withdrawal-options.use-case';
import type { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type {
  SavingsGoal,
  SavingsGoalLedger,
} from '../domain/savings-goal.entity';
import { savingsGoalLedger } from '@/test/fixtures/savings-goal-ledger.fixture';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const mockUser = createMockAuthenticatedUser();

/** Sans prévision liée, `confirmed = initialAmount − Σ retraits`. */
const makeLedger = (
  goal: Partial<SavingsGoal>,
  withdrawn = 0,
): SavingsGoalLedger =>
  savingsGoalLedger({
    goal,
    withdrawals: withdrawn
      ? [
          {
            transactionId: 'withdrawal-1',
            budgetId: 'budget-1',
            name: 'Apport travaux',
            transactionDate: '2026-01-15T10:00:00Z',
            amount: withdrawn,
            month: 1,
            year: 2026,
          },
        ]
      : [],
  });

function build() {
  const mockRepo = { findLedgers: mock().mockResolvedValue([]) };
  const warn = mock();
  const useCase = new GetSavingsGoalWithdrawalOptionsUseCase(
    mockRepo as unknown as SupabaseSavingsGoalRepository,
    { ...createMockPinoLogger(), warn },
  );
  return { mockRepo, warn, useCase };
}

describe('GetSavingsGoalWithdrawalOptionsUseCase', () => {
  it('offers each goal its confirmed balance in the account currency', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findLedgers.mockResolvedValue([
      makeLedger({ id: 'goal-1', initialAmount: 10_000 }, 4_500),
    ]);

    const options = await useCase.execute(mockUser);

    expect(options).toEqual([
      {
        goalId: 'goal-1',
        name: 'Maison',
        status: 'ACTIVE',
        availableAmount: 5_500,
        currency: 'CHF',
      },
    ]);
  });

  it.each([
    ['EUR', 'EUR', 0],
    ['USD', 'CHF', 1],
  ])('answers an account in %s in %s', async (stored, currency, warnings) => {
    const { mockRepo, warn, useCase } = build();
    mockRepo.findLedgers.mockResolvedValue([
      makeLedger({ initialAmount: 100 }),
    ]);

    const [option] = await useCase.execute({ ...mockUser, currency: stored });

    expect(option.currency).toBe(currency as 'CHF' | 'EUR');
    expect(warn).toHaveBeenCalledTimes(warnings);
  });

  it('drops goals holding nothing — empty and fully withdrawn alike', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findLedgers.mockResolvedValue([
      makeLedger({ id: 'empty', initialAmount: 0 }),
      makeLedger({ id: 'drained', initialAmount: 3_000 }, 3_000),
      makeLedger({ id: 'funded', initialAmount: 100 }),
    ]);

    const options = await useCase.execute(mockUser);

    expect(options.map((option) => option.goalId)).toEqual(['funded']);
  });

  it('drops a goal whose confirmed balance rounds to zero cents', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findLedgers.mockResolvedValue([
      makeLedger({ id: 'residue', initialAmount: 0.004 }),
      makeLedger({ id: 'funded', initialAmount: 100 }),
    ]);

    const options = await useCase.execute(mockUser);

    expect(options.map((option) => option.goalId)).toEqual(['funded']);
  });

  it('keeps paused and completed goals — their money is just as real', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findLedgers.mockResolvedValue([
      makeLedger({ id: 'paused', status: 'PAUSED', initialAmount: 500 }),
      makeLedger({ id: 'completed', status: 'COMPLETED', initialAmount: 800 }),
    ]);

    const options = await useCase.execute(mockUser);

    expect(options.map((option) => option.goalId)).toEqual([
      'completed',
      'paused',
    ]);
  });

  it('sorts the richest goal first', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findLedgers.mockResolvedValue([
      makeLedger({ id: 'small', initialAmount: 200 }),
      makeLedger({ id: 'big', initialAmount: 9_000 }),
      makeLedger({ id: 'medium', initialAmount: 1_500 }),
    ]);

    const options = await useCase.execute(mockUser);

    expect(options.map((option) => option.goalId)).toEqual([
      'big',
      'medium',
      'small',
    ]);
  });
});
