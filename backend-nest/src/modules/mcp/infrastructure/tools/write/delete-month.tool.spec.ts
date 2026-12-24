import { describe, expect, it, mock } from 'bun:test';
import { createMockAuthenticatedUser, doubleOf } from '@/test/test-mocks';
import type { BudgetDeletionImpact } from 'pulpe-shared';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { GetBudgetDeletionImpactUseCase } from '@modules/budget/application/get-budget-deletion-impact.use-case';
import type { RemoveBudgetUseCase } from '@modules/budget/application/remove-budget.use-case';
import type { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { DeleteMonthTool } from './delete-month.tool';

const user = createMockAuthenticatedUser();

const noLinks = {
  spreadForecasts: 0,
  savingsGoalForecasts: 0,
  savingsWithdrawalForecasts: 0,
  savingsWithdrawalMovements: 0,
};

const impactOf = (
  links: Partial<BudgetDeletionImpact['links']> = {},
): BudgetDeletionImpact => ({
  forecastCount: 4,
  movementCount: 2,
  links: { ...noLinks, ...links },
});

function build(
  impact: BudgetDeletionImpact | Error,
  budgetId: string | null = 'budget-1',
) {
  const fetchBudgetIdByPeriod = mock(async () => budgetId);
  const getImpact = mock(async () => {
    if (impact instanceof Error) throw impact;
    return impact;
  });
  const remove = mock(async () => impact as BudgetDeletionImpact);
  return {
    fetchBudgetIdByPeriod,
    getImpact,
    remove,
    tool: new DeleteMonthTool(
      doubleOf<SupabaseBudgetRepository>({ fetchBudgetIdByPeriod }),
      doubleOf<GetBudgetDeletionImpactUseCase>({ execute: getImpact }),
      doubleOf<RemoveBudgetUseCase>({ execute: remove }),
    ),
  };
}

describe('DeleteMonthTool', () => {
  it('should declare a destructive, non-idempotent write tool', () => {
    const { tool } = build(impactOf());

    expect(tool.name).toBe('delete_month');
    expect(tool.mode).toBe('read_write');
    expect(tool.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    });
  });

  it('should delete a month without links and name its counts', async () => {
    const { fetchBudgetIdByPeriod, getImpact, remove, tool } =
      build(impactOf());

    const result = await tool.execute({ month: 3, year: 2027 }, user);

    expect(fetchBudgetIdByPeriod).toHaveBeenCalledWith(3, 2027);
    expect(getImpact).toHaveBeenCalledWith('budget-1', user);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith('budget-1', user, false);
    expect(result.text).toBe(
      'Budget de 3/2027 supprimé (prévisions : 4, mouvements : 2).',
    );
    // A deletion is a write: it lands in the activity log.
    expect(result.wrote).toBeUndefined();
  });

  it('should delete a linked month once the user confirmed the links', async () => {
    const { remove, tool } = build(impactOf({ spreadForecasts: 1 }));

    const result = await tool.execute(
      {
        month: 3,
        year: 2027,
        confirmLinks: true,
      },
      user,
    );

    expect(remove).toHaveBeenCalledWith('budget-1', user, true);
    expect(result.text).toContain('Budget de 3/2027 supprimé');
  });

  it('should ask the user and delete nothing while the links are not confirmed', async () => {
    const { remove, tool } = build(
      impactOf({
        spreadForecasts: 2,
        savingsGoalForecasts: 1,
        savingsWithdrawalForecasts: 1,
        savingsWithdrawalMovements: 2,
      }),
    );

    for (const confirmLinks of [undefined, false]) {
      const result = await tool.execute(
        { month: 3, year: 2027, confirmLinks },
        user,
      );

      expect(result.text).toStartWith('Information manquante');
      expect(result.text).toContain('3/2027');
      expect(result.text).toContain('prévision lissée (2)');
      expect(result.text).toContain('objectif d’épargne (1)');
      expect(result.text).toContain('retrait d’épargne (3)');
      expect(result.text).toEndWith(
        'puis rappelle delete_month avec confirmLinks: true s’il accepte.',
      );
      expect(result.text.toLowerCase()).not.toContain('transaction');
      // A question changed nothing: it stays out of the activity log.
      expect(result.wrote).toBe(false);
    }
    expect(remove).not.toHaveBeenCalled();
  });

  it('should list only the links the month actually has', async () => {
    const { tool } = build(impactOf({ savingsWithdrawalMovements: 1 }));

    const result = await tool.execute({ month: 3, year: 2027 }, user);

    expect(result.text).toContain('retrait d’épargne (1)');
    expect(result.text).not.toContain('prévision lissée');
    expect(result.text).not.toContain('objectif d’épargne');
  });

  it('should answer BUDGET_NOT_FOUND for a month without budget and touch nothing', async () => {
    const { getImpact, remove, tool } = build(impactOf(), null);

    await expect(
      tool.execute({ month: 3, year: 2027, confirmLinks: true }, user),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.BUDGET_NOT_FOUND.code,
      status: 404,
    });
    expect(getImpact).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('should let a refused month propagate and delete nothing', async () => {
    const refusal = new BusinessException(
      ERROR_DEFINITIONS.BUDGET_NOT_DELETABLE,
    );
    const { remove, tool } = build(refusal);

    await expect(tool.execute({ month: 10, year: 2026 }, user)).rejects.toBe(
      refusal,
    );
    expect(remove).not.toHaveBeenCalled();
  });
});
