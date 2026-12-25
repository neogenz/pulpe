import { getLoggerToken } from 'nestjs-pino';
import { beforeEach, describe, expect, it, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { GetSavingsGoalDeletionImpactUseCase } from './get-savings-goal-deletion-impact.use-case';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoalDeletionImpact } from 'pulpe-shared';

const user = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
} satisfies AuthenticatedUser;

const impact = {
  goalId: 'goal-1',
  summary: {
    templateLineCount: 0,
    templateLineTotal: 0,
    budgetCount: 0,
    budgetLineCount: 0,
    budgetLineTotal: 0,
    transactionCount: 0,
    transactionTotal: 0,
    withdrawalCount: 0,
    withdrawalTotal: 0,
  },
  templateLines: [],
  budgets: [],
  withdrawals: [],
  revision: { templateLines: [], budgetLines: [], transactions: [] },
} satisfies SavingsGoalDeletionImpact;

describe('GetSavingsGoalDeletionImpactUseCase', () => {
  let useCase: GetSavingsGoalDeletionImpactUseCase;
  let repo: { getDeletionImpact: ReturnType<typeof jest.fn> };

  beforeEach(async () => {
    repo = { getDeletionImpact: jest.fn().mockResolvedValue(impact) };
    const module = await Test.createTestingModule({
      providers: [
        GetSavingsGoalDeletionImpactUseCase,
        { provide: SupabaseSavingsGoalRepository, useValue: repo },
        {
          provide: getLoggerToken(GetSavingsGoalDeletionImpactUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();
    useCase = module.get(GetSavingsGoalDeletionImpactUseCase);
  });

  it('answers the impact the repository reads', async () => {
    await expect(useCase.execute('goal-1', user)).resolves.toEqual(impact);
    expect(repo.getDeletionImpact).toHaveBeenCalledWith('goal-1');
  });

  it('propagates NOT_FOUND for a missing or foreign goal', async () => {
    const error = new Error('not found');
    repo.getDeletionImpact.mockRejectedValueOnce(error);

    await expect(useCase.execute('goal-1', user)).rejects.toBe(error);
  });
});
