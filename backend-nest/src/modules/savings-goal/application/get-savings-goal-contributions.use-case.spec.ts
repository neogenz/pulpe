import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { Buffer } from 'node:buffer';
import { GetSavingsGoalContributionsUseCase } from './get-savings-goal-contributions.use-case';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoalContribution } from '../domain/savings-goal.entity';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const contribution: SavingsGoalContribution = {
  lineId: 'line-1',
  name: 'Épargne mensuelle',
  amount: 500,
  checkedAt: null,
  budgetMonth: 6,
  budgetYear: 2026,
  transactions: [],
};

describe('GetSavingsGoalContributionsUseCase', () => {
  let useCase: GetSavingsGoalContributionsUseCase;
  let mockRepo: { findContributions: ReturnType<typeof jest.fn> };

  beforeEach(async () => {
    mockRepo = {
      findContributions: jest.fn().mockResolvedValue([contribution]),
    };

    const module = await Test.createTestingModule({
      providers: [
        GetSavingsGoalContributionsUseCase,
        { provide: SupabaseSavingsGoalRepository, useValue: mockRepo },
        {
          provide: getLoggerToken(GetSavingsGoalContributionsUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(GetSavingsGoalContributionsUseCase);
  });

  it('returns the contributions of the goal', async () => {
    const result = await useCase.execute('goal-1', mockUser);

    expect(result).toEqual([contribution]);
    expect(mockRepo.findContributions).toHaveBeenCalledWith('goal-1');
  });

  it('propagates NOT_FOUND from the repository (missing or foreign goal)', async () => {
    const error = new Error('SAVINGS_GOAL_NOT_FOUND');
    mockRepo.findContributions.mockRejectedValueOnce(error);

    await expect(useCase.execute('missing', mockUser)).rejects.toThrow(error);
  });
});
