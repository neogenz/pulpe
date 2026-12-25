import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { getLoggerToken } from 'nestjs-pino';
import { Buffer } from 'node:buffer';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { GetSavingsGoalWithdrawalOptionsUseCase } from './get-savings-goal-withdrawal-options.use-case';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type {
  SavingsGoal,
  SavingsGoalLedger,
} from '../domain/savings-goal.entity';
import { savingsGoalLedger } from '@/test/fixtures/savings-goal-ledger.fixture';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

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

describe('GetSavingsGoalWithdrawalOptionsUseCase', () => {
  let useCase: GetSavingsGoalWithdrawalOptionsUseCase;
  let mockRepo: { findLedgers: ReturnType<typeof jest.fn> };
  let warn: ReturnType<typeof jest.fn>;

  beforeEach(async () => {
    mockRepo = { findLedgers: jest.fn().mockResolvedValue([]) };
    warn = jest.fn();

    const module = await Test.createTestingModule({
      providers: [
        GetSavingsGoalWithdrawalOptionsUseCase,
        { provide: SupabaseSavingsGoalRepository, useValue: mockRepo },
        {
          provide: getLoggerToken(GetSavingsGoalWithdrawalOptionsUseCase.name),
          useValue: { warn },
        },
      ],
    }).compile();

    useCase = module.get(GetSavingsGoalWithdrawalOptionsUseCase);
  });

  it('offers each goal its confirmed balance in the account currency', async () => {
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
    mockRepo.findLedgers.mockResolvedValue([
      makeLedger({ initialAmount: 100 }),
    ]);

    const [option] = await useCase.execute({ ...mockUser, currency: stored });

    expect(option.currency).toBe(currency as 'CHF' | 'EUR');
    expect(warn).toHaveBeenCalledTimes(warnings);
  });

  it('drops goals holding nothing — empty and fully withdrawn alike', async () => {
    mockRepo.findLedgers.mockResolvedValue([
      makeLedger({ id: 'empty', initialAmount: 0 }),
      makeLedger({ id: 'drained', initialAmount: 3_000 }, 3_000),
      makeLedger({ id: 'funded', initialAmount: 100 }),
    ]);

    const options = await useCase.execute(mockUser);

    expect(options.map((option) => option.goalId)).toEqual(['funded']);
  });

  it('drops a goal whose confirmed balance rounds to zero cents', async () => {
    mockRepo.findLedgers.mockResolvedValue([
      makeLedger({ id: 'residue', initialAmount: 0.004 }),
      makeLedger({ id: 'funded', initialAmount: 100 }),
    ]);

    const options = await useCase.execute(mockUser);

    expect(options.map((option) => option.goalId)).toEqual(['funded']);
  });

  it('keeps paused and completed goals — their money is just as real', async () => {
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
