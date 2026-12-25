import { describe, expect, it, mock } from 'bun:test';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { RecalculateBudgetBalancesUseCase } from './recalculate-budget-balances.use-case';
import type { Budget } from '../domain/budget.entity';
import { GenerateBudgetsUseCase } from './generate-budgets.use-case';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aBudget } from '@/test/builders';

const user = createMockAuthenticatedUser();

const budgets: Budget[] = [
  aBudget({ userId: user.id, month: 12, description: 'Budget 12/2026' }),
  aBudget({
    id: 'budget-2',
    userId: user.id,
    year: 2027,
    description: 'Budget 1/2027',
  }),
];

function build() {
  const repo = {
    generateBudgetsFromTemplateAtomically: mock().mockResolvedValue({
      createdBudgetIds: ['budget-1', 'budget-2'],
      skippedMonths: [{ month: 2, year: 2027 }],
    }),
    // Newest first, as the repository answers.
    fetchBudgets: mock().mockResolvedValue([...budgets].reverse()),
    deleteBudgetsByIds: mock().mockResolvedValue(true),
  };
  const recalculate = mock().mockResolvedValue([]);
  const warn = mock();
  const useCase = new GenerateBudgetsUseCase(
    repo as unknown as SupabaseBudgetRepository,
    { recalculate } as unknown as RecalculateBudgetBalancesUseCase,
    { ...createMockPinoLogger(), warn },
  );
  return { repo, recalculate, warn, useCase };
}

describe('GenerateBudgetsUseCase', () => {
  it('generates once, recalculates every created budget and returns created and skipped periods', async () => {
    const { repo, recalculate, useCase } = build();

    const result = await useCase.execute(
      {
        templateId: '11111111-1111-4111-8111-111111111111',
        startMonth: 12,
        startYear: 2026,
        count: 3,
      },
      user,
    );

    expect(repo.generateBudgetsFromTemplateAtomically).toHaveBeenCalledWith({
      userId: user.id,
      templateId: '11111111-1111-4111-8111-111111111111',
      startMonth: 12,
      startYear: 2026,
      count: 3,
    });
    expect(recalculate.mock.calls).toEqual([[['budget-1', 'budget-2']]]);
    expect(repo.fetchBudgets.mock.calls).toEqual([
      [{ ids: ['budget-1', 'budget-2'] }],
    ]);
    expect(result).toEqual({
      budgets,
      skippedMonths: [{ month: 2, year: 2027 }],
    });
  });

  it('deletes the whole created batch when an encrypted recalculation fails', async () => {
    const { repo, recalculate, useCase } = build();

    const recalculationError = new Error('decrypt failed');
    recalculate.mockRejectedValueOnce(recalculationError);

    await expect(
      useCase.execute(
        {
          templateId: '11111111-1111-4111-8111-111111111111',
          startMonth: 12,
          startYear: 2026,
          count: 2,
        },
        user,
      ),
    ).rejects.toMatchObject({
      code: 'ERR_BUDGET_GENERATE_FAILED',
      cause: recalculationError,
    });
    expect(repo.deleteBudgetsByIds).toHaveBeenCalledWith([
      'budget-1',
      'budget-2',
    ]);
    expect(repo.fetchBudgets).not.toHaveBeenCalled();
  });

  it('deletes committed budgets when the RPC response fails validation', async () => {
    const { repo, useCase } = build();

    const validationError = new BusinessException(
      ERROR_DEFINITIONS.BUDGET_GENERATE_FAILED,
      undefined,
      { createdBudgetIds: ['budget-1', 'budget-2'] },
    );
    repo.generateBudgetsFromTemplateAtomically.mockRejectedValueOnce(
      validationError,
    );

    await expect(
      useCase.execute(
        {
          templateId: '11111111-1111-4111-8111-111111111111',
          startMonth: 12,
          startYear: 2026,
          count: 2,
        },
        user,
      ),
    ).rejects.toMatchObject({ cause: validationError });

    expect(repo.deleteBudgetsByIds).toHaveBeenCalledWith([
      'budget-1',
      'budget-2',
    ]);
  });

  it('reports every created budget as orphaned when rollback fails', async () => {
    const { repo, recalculate, warn, useCase } = build();

    const recalculationError = new Error('decrypt failed');
    const rollbackError = new Error('database unavailable');
    recalculate.mockRejectedValueOnce(recalculationError);
    repo.deleteBudgetsByIds.mockRejectedValueOnce(rollbackError);

    await expect(
      useCase.execute(
        {
          templateId: '11111111-1111-4111-8111-111111111111',
          startMonth: 12,
          startYear: 2026,
          count: 2,
        },
        user,
      ),
    ).rejects.toMatchObject({
      cause: recalculationError,
      details: undefined,
      loggingContext: { orphanedBudgetIds: ['budget-1', 'budget-2'] },
    });
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        err: rollbackError,
        originalErrMessage: 'decrypt failed',
      }),
      'Rollback of created budgets failed; budgets remain orphaned',
    );
  });
});
