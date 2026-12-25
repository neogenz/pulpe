import { describe, expect, it, mock } from 'bun:test';
import type { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { CreateBudgetLineSpreadUseCase } from '@modules/budget-line/application/create-budget-line-spread.use-case';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { LinkedSavingLine } from 'pulpe-shared';
import type { SavingsGoal } from '../domain/savings-goal.entity';
import { savingsGoalLedger } from '@/test/fixtures/savings-goal-ledger.fixture';
import { ApplySavingsGoalPlanUseCase } from './apply-savings-goal-plan.use-case';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const user = createMockAuthenticatedUser();

function periodFromIndex(index: number): { month: number; year: number } {
  const year = Math.floor((index - 1) / 12);
  return { month: index - year * 12, year };
}

function build() {
  const now = new Date();
  const currentIndex = now.getFullYear() * 12 + now.getMonth() + 1;
  const periods: { month: number; year: number }[] = Array.from(
    { length: 24 },
    (_, index) => periodFromIndex(currentIndex + index),
  );
  const line = (index: number): LinkedSavingLine => ({
    id: `line-${index}`,
    amount: 0,
    kind: 'saving',
    checkedAt: null,
    isManuallyAdjusted: false,
    ...periods[index],
  });
  const existingLines: LinkedSavingLine[] = [line(0), line(1)];
  const goal: Partial<SavingsGoal> = {
    targetAmount: 24_000,
    initialAmount: 10_000,
    targetDate: `${periods[23].year}-${String(periods[23].month).padStart(2, '0')}-15`,
    createdAt: now.toISOString(),
  };
  const repo = {
    // Filling the months moves the revision, so the second read has another.
    findLedger: mock()
      .mockResolvedValueOnce(
        savingsGoalLedger({ goal, lines: existingLines, balanceRevision: 7 }),
      )
      .mockResolvedValue(
        savingsGoalLedger({
          goal,
          lines: periods.map((_, index) => line(index)),
          balanceRevision: 8,
        }),
      ),
    applyPlan: mock().mockResolvedValue({
      updatedLines: [],
      touchedBudgetIds: periods.map((_, index) => `budget-${index}`),
    }),
  };
  const spread = {
    fanOut: mock().mockResolvedValue({
      spreadGroupId: 'group-1',
      lines: [],
      createdBudgets: periods.slice(2).map((item, index) => ({
        id: `budget-${index + 2}`,
        ...item,
      })),
      skippedMonths: [],
    }),
  };
  const recalculation = { recalculate: mock().mockResolvedValue(undefined) };
  const logger = createMockPinoLogger();
  const useCase = new ApplySavingsGoalPlanUseCase(
    repo as unknown as SupabaseSavingsGoalRepository,
    recalculation as unknown as RecalculateBudgetBalancesUseCase,
    spread as unknown as CreateBudgetLineSpreadUseCase,
    logger,
  );
  return {
    periods,
    existingLines,
    goal,
    repo,
    spread,
    recalculation,
    logger,
    useCase,
  };
}

describe('ApplySavingsGoalPlanUseCase provisioning', () => {
  it('routes a signed plan-only withdrawal without provisioning a budget', async () => {
    const { periods, repo, spread, recalculation, useCase } = build();
    repo.applyPlan.mockResolvedValueOnce({
      updatedLines: [],
      touchedBudgetIds: [],
    });

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: [],
        planWithdrawalAdjustments: [{ ...periods[0], amount: -4_500 }],
      },
      user,
    );

    expect(spread.fanOut).not.toHaveBeenCalled();
    expect(repo.applyPlan).toHaveBeenCalledWith(
      'goal-1',
      [],
      expect.any(Number),
      [{ ...periods[0], amount: -4_500 }],
      7,
    );
    expect(recalculation.recalculate).toHaveBeenCalledWith([]);
  });

  it('routes zero as removal of an existing plan-only withdrawal', async () => {
    const { periods, repo, useCase } = build();

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: [],
        planWithdrawalAdjustments: [{ ...periods[0], amount: 0 }],
      },
      user,
    );

    expect(repo.applyPlan).toHaveBeenCalledWith(
      'goal-1',
      [],
      expect.any(Number),
      [{ ...periods[0], amount: 0 }],
      7,
    );
  });

  it('atomically replaces a plan-only withdrawal with one positive line adjustment', async () => {
    const { periods, existingLines, repo, useCase } = build();
    repo.applyPlan.mockResolvedValueOnce({
      updatedLines: [],
      touchedBudgetIds: [],
    });
    const budgetLineId = existingLines[0].id;

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: [{ budgetLineId, amount: 1_260 }],
        planWithdrawalAdjustments: [{ ...periods[0], amount: 0 }],
      },
      user,
    );

    expect(repo.applyPlan).toHaveBeenCalledWith(
      'goal-1',
      [{ budgetLineId, amount: 1_260 }],
      expect.any(Number),
      [{ ...periods[0], amount: 0 }],
      7,
    );
  });

  it('writes against the revision read after the missing months were filled', async () => {
    const { periods, repo, useCase } = build();

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: [],
        missingMonthAdjustments: [{ ...periods[2], amount: 1000 }],
      },
      user,
    );

    expect(repo.applyPlan.mock.calls[0][4]).toBe(8);
  });

  it('accepts a direct withdrawal equal to the projected stock', async () => {
    const { periods, goal, repo, useCase } = build();
    repo.findLedger.mockReset().mockResolvedValue(
      savingsGoalLedger({
        goal: { ...goal, targetAmount: 1_000, initialAmount: 1_000 },
      }),
    );

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: [],
        planWithdrawalAdjustments: [{ ...periods[0], amount: -1_000 }],
      },
      user,
    );

    expect(repo.applyPlan).toHaveBeenCalledTimes(1);
  });

  it('rejects a direct withdrawal one cent above the projected stock', async () => {
    const { periods, goal, repo, useCase } = build();
    repo.findLedger.mockReset().mockResolvedValue(
      savingsGoalLedger({
        goal: { ...goal, targetAmount: 1_000, initialAmount: 1_000 },
      }),
    );

    await expect(
      useCase.execute(
        'goal-1',
        {
          monthAdjustments: [],
          planWithdrawalAdjustments: [{ ...periods[0], amount: -1_000.01 }],
        },
        user,
      ),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE',
    });
    expect(repo.applyPlan).not.toHaveBeenCalled();
  });

  it('provisions the 22 missing budgets then applies all 24 monthly shares once', async () => {
    const { periods, existingLines, repo, spread, recalculation, useCase } =
      build();

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: existingLines.map((line) => ({
          budgetLineId: line.id,
          amount: 1000,
        })),
        missingMonthAdjustments: periods.slice(2).map((item) => ({
          ...item,
          amount: 1000,
        })),
      },
      user,
    );

    expect(spread.fanOut.mock.calls[0][0].tranches).toEqual(
      periods.slice(2).map((item) => ({ ...item, amount: 1000 })),
    );
    expect(repo.applyPlan).toHaveBeenCalledTimes(1);
    expect(repo.applyPlan.mock.calls[0][1]).toHaveLength(24);
    expect(recalculation.recalculate).toHaveBeenCalledTimes(1);
    expect(recalculation.recalculate.mock.calls[0][0]).toHaveLength(24);
  });

  it('fills a missing month with a linked forecast, no Mois Type line involved', async () => {
    const { periods, spread, useCase } = build();

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: [],
        missingMonthAdjustments: [{ ...periods[2], amount: 1000 }],
      },
      user,
    );

    const [input] = spread.fanOut.mock.calls[0];
    expect(input.kind).toBe('saving');
    expect(input.savingsGoalId).toBe('goal-1');
    expect(input.name).toBe('Maison');
    expect(input.tranches).toEqual([{ ...periods[2], amount: 1000 }]);
  });

  it('applies existing-line adjustments when the objective has no deadline', async () => {
    const { existingLines, goal, repo, useCase } = build();
    repo.findLedger.mockReset().mockResolvedValue(
      savingsGoalLedger({
        goal: { ...goal, targetAmount: null, targetDate: null },
        lines: existingLines,
      }),
    );

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: [{ budgetLineId: existingLines[0].id, amount: 500 }],
      },
      user,
    );

    expect(repo.applyPlan).toHaveBeenCalledTimes(1);
  });

  it('does not provision missing months for an objective without a deadline', async () => {
    const { periods, existingLines, goal, repo, spread, useCase } = build();
    repo.findLedger.mockReset().mockResolvedValue(
      savingsGoalLedger({
        goal: { ...goal, targetAmount: null, targetDate: null },
        lines: existingLines,
      }),
    );

    await expect(
      useCase.execute(
        'goal-1',
        {
          monthAdjustments: [],
          missingMonthAdjustments: [{ ...periods[2], amount: 500 }],
        },
        user,
      ),
    ).rejects.toMatchObject({ code: 'ERR_SAVINGS_GOAL_PLAN_LINE_INVALID' });
    expect(spread.fanOut).not.toHaveBeenCalled();
    expect(repo.applyPlan).not.toHaveBeenCalled();
  });

  it('creates the missing linked forecast in an already-materialized budget', async () => {
    const { periods, repo, spread, useCase } = build();

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: [],
        missingMonthAdjustments: [{ ...periods[2], amount: 1000 }],
      },
      user,
    );

    expect(spread.fanOut).toHaveBeenCalledWith(
      expect.objectContaining({
        savingsGoalId: 'goal-1',
        tranches: [{ ...periods[2], amount: 1000 }],
      }),
      user,
    );
    expect(repo.applyPlan).toHaveBeenCalledTimes(1);
  });

  it('drops a zero-amount gap without taking the valid adjustment down with it', async () => {
    const { periods, existingLines, repo, spread, useCase } = build();

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: [{ budgetLineId: existingLines[0].id, amount: 500 }],
        missingMonthAdjustments: [{ ...periods[2], amount: 0 }],
      },
      user,
    );

    expect(spread.fanOut).not.toHaveBeenCalled();
    expect(repo.applyPlan.mock.calls[0][1]).toEqual([
      { budgetLineId: existingLines[0].id, amount: 500 },
    ]);
  });

  it('provisions nothing when every gap an older client sent is zero', async () => {
    const { periods, repo, spread, useCase } = build();

    await useCase.execute(
      'goal-1',
      {
        monthAdjustments: [],
        missingMonthAdjustments: periods
          .slice(2, 5)
          .map((item) => ({ ...item, amount: 0 })),
      },
      user,
    );

    expect(spread.fanOut).not.toHaveBeenCalled();
    expect(repo.applyPlan.mock.calls[0][1]).toEqual([]);
  });

  it('rejects a missing period outside the goal horizon', async () => {
    const { periods, spread, useCase } = build();

    const afterTarget = periodFromIndex(
      periods[23].year * 12 + periods[23].month + 1,
    );

    await expect(
      useCase.execute(
        'goal-1',
        {
          monthAdjustments: [],
          missingMonthAdjustments: [{ ...afterTarget, amount: 1000 }],
        },
        user,
      ),
    ).rejects.toMatchObject({ code: 'ERR_SAVINGS_GOAL_PLAN_LINE_INVALID' });
    expect(spread.fanOut).not.toHaveBeenCalled();
  });

  it('writes no plan when one period could not be provisioned', async () => {
    const { periods, repo, spread, useCase } = build();
    spread.fanOut.mockResolvedValue({
      spreadGroupId: 'group-1',
      lines: [],
      createdBudgets: [{ id: 'budget-created' }],
      skippedMonths: [periods[3]],
    });

    await expect(
      useCase.execute(
        'goal-1',
        {
          monthAdjustments: [],
          missingMonthAdjustments: periods.slice(2, 4).map((item) => ({
            ...item,
            amount: 1000,
          })),
        },
        user,
      ),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_PLAN_MONTH_UNPROVISIONABLE',
    });
    expect(repo.applyPlan).not.toHaveBeenCalled();
  });

  it('recalculates nothing when the final amount RPC fails', async () => {
    const { periods, repo, spread, recalculation, useCase } = build();
    repo.applyPlan.mockRejectedValueOnce(new Error('rpc failed'));

    await expect(
      useCase.execute(
        'goal-1',
        {
          monthAdjustments: [],
          missingMonthAdjustments: [{ ...periods[2], amount: 1000 }],
        },
        user,
      ),
    ).rejects.toThrow('rpc failed');

    expect(spread.fanOut).toHaveBeenCalledTimes(1);
    expect(recalculation.recalculate).not.toHaveBeenCalled();
  });

  it('reuses linked budgets provisioned before a failed final RPC on retry', async () => {
    const { periods, existingLines, repo, spread, logger, useCase } = build();

    const dto = {
      monthAdjustments: existingLines.map((line) => ({
        budgetLineId: line.id,
        amount: 1000,
      })),
      missingMonthAdjustments: periods.slice(2).map((item) => ({
        ...item,
        amount: 1000,
      })),
    };
    repo.applyPlan.mockRejectedValueOnce(new Error('rpc failed'));

    await expect(useCase.execute('goal-1', dto, user)).rejects.toThrow(
      'rpc failed',
    );

    await expect(useCase.execute('goal-1', dto, user)).resolves.toBeDefined();

    expect(spread.fanOut).toHaveBeenCalledTimes(1);
    expect(repo.applyPlan).toHaveBeenCalledTimes(2);
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ provisionedMonthCount: 0 }),
      'Savings goal plan applied',
    );
  });
});
