import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { GetSavingsGoalDeletionImpactUseCase } from './get-savings-goal-deletion-impact.use-case';
import type { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoalDeletionImpact } from 'pulpe-shared';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const user = createMockAuthenticatedUser() satisfies AuthenticatedUser;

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

function build() {
  const repo = { getDeletionImpact: mock().mockResolvedValue(impact) };
  const useCase = new GetSavingsGoalDeletionImpactUseCase(
    repo as unknown as SupabaseSavingsGoalRepository,
    createMockPinoLogger(),
  );
  return { repo, useCase };
}

describe('GetSavingsGoalDeletionImpactUseCase', () => {
  it('answers the impact the repository reads', async () => {
    const { repo, useCase } = build();

    await expect(useCase.execute('goal-1', user)).resolves.toEqual(impact);
    expect(repo.getDeletionImpact).toHaveBeenCalledWith('goal-1');
  });

  it('propagates NOT_FOUND for a missing or foreign goal', async () => {
    const { repo, useCase } = build();

    const error = new Error('not found');
    repo.getDeletionImpact.mockRejectedValueOnce(error);

    await expect(useCase.execute('goal-1', user)).rejects.toBe(error);
  });
});
