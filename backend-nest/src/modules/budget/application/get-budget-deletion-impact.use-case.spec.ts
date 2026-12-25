import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
  mock,
} from 'bun:test';
import { GetBudgetDeletionImpactUseCase } from './get-budget-deletion-impact.use-case';
import type { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { BudgetDeletionLinkRows } from '../domain/budget-deletion';
import type { Budget } from '../domain/budget.entity';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { aBudget } from '@/test/builders';
import { createMockAuthenticatedUser } from '@/test/test-mocks';

const user = createMockAuthenticatedUser({ id: 'user-1' });

// Zurich noon: the live period is October 2026 unless a pay day shifts it.
const TODAY = '2026-10-20T10:00:00Z';

const noLinks: BudgetDeletionLinkRows = {
  lines: [
    {
      id: 'line-1',
      spreadGroupId: null,
      savingsGoalId: null,
      savingsWithdrawalGroupId: null,
      sourceSavingsGoalId: null,
    },
  ],
  movements: [{ budgetLineId: null, sourceSavingsGoalId: null }],
};

function budgetAt(month: number, year: number): Budget {
  return aBudget({ month, year, description: 'Budget' });
}

async function businessError(
  run: () => Promise<unknown>,
): Promise<BusinessException> {
  try {
    await run();
  } catch (error) {
    if (error instanceof BusinessException) return error;
    throw error;
  }
  throw new Error('expected a BusinessException');
}

function build() {
  const mockRepo = {
    fetchBudgetById: mock().mockResolvedValue(budgetAt(11, 2026)),
    fetchDeletionLinkRows: mock().mockResolvedValue(noLinks),
    deleteBudget: mock().mockResolvedValue(undefined),
  };
  const useCase = new GetBudgetDeletionImpactUseCase(
    mockRepo as unknown as SupabaseBudgetRepository,
  );
  return { mockRepo, useCase };
}

describe('GetBudgetDeletionImpactUseCase', () => {
  beforeEach(() => {
    setSystemTime(new Date(TODAY));
  });

  afterEach(() => setSystemTime());

  it('returns the counts of a future month with no links', async () => {
    const { mockRepo, useCase } = build();

    const impact = await useCase.execute('budget-1', user);

    expect(mockRepo.fetchBudgetById).toHaveBeenCalledWith('budget-1', 'user-1');
    expect(mockRepo.fetchDeletionLinkRows).toHaveBeenCalledWith('budget-1');
    expect(impact).toEqual({
      forecastCount: 1,
      movementCount: 1,
      links: {
        spreadForecasts: 0,
        savingsGoalForecasts: 0,
        savingsWithdrawalForecasts: 0,
        savingsWithdrawalMovements: 0,
      },
    });
    expect(mockRepo.deleteBudget).not.toHaveBeenCalled();
  });

  it('refuses the current month without reading its links', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.fetchBudgetById.mockResolvedValue(budgetAt(10, 2026));

    const error = await businessError(() => useCase.execute('budget-1', user));

    expect(error.code).toBe(ERROR_DEFINITIONS.BUDGET_NOT_DELETABLE.code);
    expect(error.getStatus()).toBe(409);
    expect(error.loggingContext).toEqual({
      operation: 'budget.deletionImpact',
      entityId: 'budget-1',
    });
    expect(mockRepo.fetchDeletionLinkRows).not.toHaveBeenCalled();
  });

  it('propagates the 404 of an unknown or foreign id', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.fetchBudgetById.mockRejectedValue(
      new BusinessException(ERROR_DEFINITIONS.BUDGET_NOT_FOUND, {
        id: 'budget-1',
      }),
    );

    const error = await businessError(() => useCase.execute('budget-1', user));

    expect(error.code).toBe(ERROR_DEFINITIONS.BUDGET_NOT_FOUND.code);
    expect(error.getStatus()).toBe(404);
    expect(mockRepo.fetchDeletionLinkRows).not.toHaveBeenCalled();
  });
});
