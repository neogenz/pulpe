import { describe, it, expect, mock } from 'bun:test';
import { GetSavingsGoalContributionsUseCase } from './get-savings-goal-contributions.use-case';
import type { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoalContribution } from '../domain/savings-goal.entity';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const mockUser = createMockAuthenticatedUser();

const contribution: SavingsGoalContribution = {
  lineId: 'line-1',
  name: 'Épargne mensuelle',
  amount: 500,
  checkedAt: null,
  budgetMonth: 6,
  budgetYear: 2026,
  transactions: [],
};

function build() {
  const mockRepo = {
    findContributions: mock().mockResolvedValue([contribution]),
  };
  const useCase = new GetSavingsGoalContributionsUseCase(
    mockRepo as unknown as SupabaseSavingsGoalRepository,
    createMockPinoLogger(),
  );
  return { mockRepo, useCase };
}

describe('GetSavingsGoalContributionsUseCase', () => {
  it('returns the contributions of the goal', async () => {
    const { mockRepo, useCase } = build();

    const result = await useCase.execute('goal-1', mockUser);

    expect(result).toEqual([contribution]);
    expect(mockRepo.findContributions).toHaveBeenCalledWith('goal-1');
  });

  it('propagates NOT_FOUND from the repository (missing or foreign goal)', async () => {
    const { mockRepo, useCase } = build();

    const error = new Error('SAVINGS_GOAL_NOT_FOUND');
    mockRepo.findContributions.mockRejectedValueOnce(error);

    await expect(useCase.execute('missing', mockUser)).rejects.toThrow(error);
  });
});
