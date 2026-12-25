import { describe, expect, it, mock } from 'bun:test';
import {
  getBudgetPeriodForDate,
  periodFromIndex,
  periodIndex,
  type BudgetPeriod,
} from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import type { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { CreateBudgetLineSpreadUseCase } from '@modules/budget-line/application/create-budget-line-spread.use-case';
import type { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import type { BulkTemplateLineOperationsUseCase } from '@modules/budget-template/application/bulk-template-line-operations.use-case';
import { CreateSavingsGoalUseCase } from './create-savings-goal.use-case';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const GOAL_ID = 'b3f1c0de-0000-4000-8000-000000000001';

const periodAtOffset = (
  offset: number,
  payDayOfMonth: number | null = null,
): BudgetPeriod =>
  periodFromIndex(
    periodIndex(getBudgetPeriodForDate(new Date(), payDayOfMonth)) + offset,
  );

/** Day 15 lands in its own calendar month whatever the pay day (1, ≤15 or >15). */
const dayOfPeriod = (period: BudgetPeriod, day: number): string =>
  `${period.year}-${String(period.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

const userWithPayDay = (payDayOfMonth: number | null) =>
  createMockAuthenticatedUser({ payDayOfMonth });

const user = userWithPayDay(null);

const goalWithTargetDate = (targetDate: string) => ({
  id: GOAL_ID,
  userId: user.id,
  name: 'Canapé',
  startDate: null,
  targetAmount: 3700,
  targetDate,
  status: 'ACTIVE' as const,
  createdAt: '2026-07-16T08:00:00Z',
  updatedAt: '2026-07-16T08:00:00Z',
  originalTargetAmount: null,
  originalCurrency: null,
  targetCurrency: null,
  exchangeRate: null,
  initialAmount: null,
});

function build() {
  const repo = {
    insert: mock(),
    findMaterializedPeriods: mock().mockResolvedValue(
      [-2, -1, 0, 1, 2, 3, 4, 5].map((offset) => periodAtOffset(offset)),
    ),
  };
  const spread = {
    fanOut: mock().mockResolvedValue({
      spreadGroupId: GOAL_ID,
      lines: [{ id: 'line-1' }],
      createdBudgets: [],
      skippedMonths: [],
    }),
  };
  const templateRepo = {
    findDefaultTemplateId: mock().mockResolvedValue('template-1'),
  };
  const bulkTemplateLines = {
    execute: mock().mockResolvedValue({ createdLines: [{ id: 'line-1' }] }),
  };
  const logger = createMockPinoLogger();
  const useCase = new CreateSavingsGoalUseCase(
    repo as unknown as SupabaseSavingsGoalRepository,
    spread as unknown as CreateBudgetLineSpreadUseCase,
    templateRepo as unknown as SupabaseBudgetTemplateRepository,
    bulkTemplateLines as unknown as BulkTemplateLineOperationsUseCase,
    logger,
  );
  const createGoal = async (
    targetDate: string,
    monthlyContribution: number | undefined,
    authenticatedUser: AuthenticatedUser = user,
  ) => {
    repo.insert.mockResolvedValue(goalWithTargetDate(targetDate));
    return useCase.execute(
      {
        name: 'Canapé',
        targetAmount: 3700,
        targetDate,
        status: 'ACTIVE',
        ...(monthlyContribution != null ? { monthlyContribution } : {}),
      },
      authenticatedUser,
    );
  };
  const trancheePeriods = (): BudgetPeriod[] =>
    spread.fanOut.mock.calls[0][0].tranches.map(
      ({ month, year }: BudgetPeriod) => ({ month, year }),
    );
  return {
    repo,
    spread,
    templateRepo,
    bulkTemplateLines,
    logger,
    useCase,
    createGoal,
    trancheePeriods,
  };
}

describe('CreateSavingsGoalUseCase — contribution plans', () => {
  it('should materialize one forecast per budgeted month up to the target period', async () => {
    const { createGoal, trancheePeriods } = build();

    await createGoal(dayOfPeriod(periodAtOffset(2), 15), 692.5);

    expect(trancheePeriods()).toEqual([
      periodAtOffset(0),
      periodAtOffset(1),
      periodAtOffset(2),
    ]);
  });

  it('should carry the monthly contribution on every materialized month', async () => {
    const { spread, createGoal } = build();

    await createGoal(dayOfPeriod(periodAtOffset(2), 15), 692.5);

    const [input] = spread.fanOut.mock.calls[0];
    expect(input.tranches.map((t: { amount: number }) => t.amount)).toEqual([
      692.5, 692.5, 692.5,
    ]);
    expect(input.kind).toBe('saving');
    expect(input.savingsGoalId).toBe(GOAL_ID);
    expect(input.name).toBe('Canapé');
  });

  it('should exclude the period after the target date', async () => {
    const { createGoal, trancheePeriods } = build();

    await createGoal(dayOfPeriod(periodAtOffset(2), 15), 692.5);

    expect(trancheePeriods()).not.toContainEqual(periodAtOffset(3));
  });

  it('should exclude periods before the current one', async () => {
    const { createGoal, trancheePeriods } = build();

    await createGoal(dayOfPeriod(periodAtOffset(2), 15), 692.5);

    expect(trancheePeriods()).not.toContainEqual(periodAtOffset(-1));
  });

  it('starts dated forecasts at a future start date', async () => {
    const { repo, useCase, trancheePeriods } = build();

    const startDate = dayOfPeriod(periodAtOffset(2), 15);
    const targetDate = dayOfPeriod(periodAtOffset(4), 15);
    repo.insert.mockResolvedValue({
      ...goalWithTargetDate(targetDate),
      startDate,
    });

    await useCase.execute(
      {
        name: 'Canapé',
        startDate,
        targetAmount: 3700,
        targetDate,
        status: 'ACTIVE',
        monthlyContribution: 692.5,
      },
      user,
    );

    expect(trancheePeriods()).toEqual([
      periodAtOffset(2),
      periodAtOffset(3),
      periodAtOffset(4),
    ]);
  });

  it('should never materialize a month that has no budget yet', async () => {
    const { repo, createGoal, trancheePeriods } = build();

    repo.findMaterializedPeriods.mockResolvedValue([
      periodAtOffset(0),
      periodAtOffset(2),
    ]);

    await createGoal(dayOfPeriod(periodAtOffset(3), 15), 692.5);

    expect(trancheePeriods()).toEqual([periodAtOffset(0), periodAtOffset(2)]);
  });

  it('should use the goal id as the spread idempotency key', async () => {
    const { spread, createGoal } = build();

    await createGoal(dayOfPeriod(periodAtOffset(1), 15), 692.5);

    expect(spread.fanOut.mock.calls[0][0].spreadGroupId).toBe(GOAL_ID);
  });

  it('should bound the horizon on the pay-day cycle, not the calendar', async () => {
    const { repo, spread, createGoal, trancheePeriods } = build();

    const payDayUser = userWithPayDay(27);
    repo.findMaterializedPeriods.mockResolvedValue(
      [0, 1, 2, 3, 4].map((offset) => periodAtOffset(offset, 27)),
    );
    const targetPeriod = periodAtOffset(3, 27);

    await createGoal(dayOfPeriod(targetPeriod, 26), 692.5, payDayUser);
    const beforePayDay = trancheePeriods().length;
    spread.fanOut.mockClear();
    await createGoal(dayOfPeriod(targetPeriod, 27), 692.5, payDayUser);

    expect(trancheePeriods().length).toBe(beforePayDay + 1);
  });

  it('should create the goal without any forecast when no contribution is opted in', async () => {
    const { repo, spread, createGoal } = build();

    const result = await createGoal(
      dayOfPeriod(periodAtOffset(2), 15),
      undefined,
    );

    expect(result.id).toBe(GOAL_ID);
    expect(spread.fanOut).not.toHaveBeenCalled();
    expect(repo.findMaterializedPeriods).not.toHaveBeenCalled();
  });

  it('should create a name-only objective', async () => {
    const { repo, spread, useCase } = build();

    repo.insert.mockResolvedValue({
      ...goalWithTargetDate('2099-01-01'),
      name: 'Matelas',
      targetAmount: null,
      targetDate: null,
    });

    await useCase.execute({ name: 'Matelas', status: 'ACTIVE' }, user);

    expect(repo.insert).toHaveBeenCalledWith({
      name: 'Matelas',
      status: 'ACTIVE',
    });
    expect(spread.fanOut).not.toHaveBeenCalled();
  });

  it('creates one linked recurring template line for an undated monthly contribution', async () => {
    const { repo, spread, bulkTemplateLines, useCase } = build();

    repo.insert.mockResolvedValue({
      ...goalWithTargetDate('2099-01-01'),
      name: 'Matelas',
      targetAmount: null,
      targetDate: null,
    });

    await useCase.execute(
      {
        name: 'Matelas',
        status: 'ACTIVE',
        monthlyContribution: 250,
      },
      user,
    );

    expect(repo.findMaterializedPeriods).not.toHaveBeenCalled();
    expect(spread.fanOut).not.toHaveBeenCalled();
    expect(bulkTemplateLines.execute).toHaveBeenCalledWith(
      'template-1',
      {
        create: [
          {
            name: 'Matelas',
            amount: 250,
            kind: 'saving',
            recurrence: 'fixed',
            description: '',
            savingsGoalId: GOAL_ID,
          },
        ],
        update: [],
        delete: [],
        propagateToBudgets: true,
      },
      user,
    );
  });

  it('keeps an undated goal and warns when the template line was not created', async () => {
    const { repo, bulkTemplateLines, logger, useCase } = build();

    bulkTemplateLines.execute.mockResolvedValue({ createdLines: [] });
    repo.insert.mockResolvedValue({
      ...goalWithTargetDate('2099-01-01'),
      targetDate: null,
    });

    const result = await useCase.execute(
      { name: 'Matelas', status: 'ACTIVE', monthlyContribution: 250 },
      user,
    );

    expect(result.id).toBe(GOAL_ID);
    expect(logger.warn.mock.calls[0]![0]).toMatchObject({
      err: {
        loggingContext: {
          operation: 'templateLinePropagation.createLineAndPropagate',
          templateId: 'template-1',
          savingsGoalId: GOAL_ID,
        },
      },
    });
    expect(logger.info.mock.calls[0]![0]).toMatchObject({
      baselineCreated: false,
    });
  });

  it('keeps dated monthly contributions on bounded one-off forecasts', async () => {
    const { spread, templateRepo, bulkTemplateLines, createGoal } = build();

    await createGoal(dayOfPeriod(periodAtOffset(2), 15), 692.5);

    expect(spread.fanOut).toHaveBeenCalledTimes(1);
    expect(bulkTemplateLines.execute).not.toHaveBeenCalled();
    expect(templateRepo.findDefaultTemplateId).not.toHaveBeenCalled();
  });

  it('keeps an undated goal when no default template exists', async () => {
    const { repo, templateRepo, bulkTemplateLines, logger, useCase } = build();

    templateRepo.findDefaultTemplateId.mockResolvedValue(null);
    repo.insert.mockResolvedValue({
      ...goalWithTargetDate('2099-01-01'),
      targetDate: null,
    });

    const result = await useCase.execute(
      {
        name: 'Matelas',
        targetAmount: 3000,
        status: 'ACTIVE',
        monthlyContribution: 250,
      },
      user,
    );

    expect(result.id).toBe(GOAL_ID);
    expect(bulkTemplateLines.execute).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('should still create the goal when no budget exists in the horizon', async () => {
    const { repo, spread, logger, createGoal } = build();

    repo.findMaterializedPeriods.mockResolvedValue([periodAtOffset(-3)]);

    const result = await createGoal(dayOfPeriod(periodAtOffset(2), 15), 692.5);

    expect(result.id).toBe(GOAL_ID);
    expect(spread.fanOut).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('should warn when a budgeted month received no forecast', async () => {
    const { spread, logger, createGoal } = build();

    spread.fanOut.mockResolvedValue({
      spreadGroupId: GOAL_ID,
      lines: [{ id: 'line-1' }],
      createdBudgets: [],
      skippedMonths: [periodAtOffset(1)],
    });

    await createGoal(dayOfPeriod(periodAtOffset(2), 15), 692.5);

    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('should still create the goal when the fan-out fails', async () => {
    const { spread, logger, createGoal } = build();

    spread.fanOut.mockRejectedValue(new Error('spread down'));

    const result = await createGoal(dayOfPeriod(periodAtOffset(2), 15), 692.5);

    expect(result.id).toBe(GOAL_ID);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('should surface a committed fan-out recalculation failure', async () => {
    const { spread, createGoal } = build();

    spread.fanOut.mockRejectedValue(
      new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_SPREAD_RECALCULATION_FAILED,
        undefined,
        { partialFailure: true, affectedBudgetIds: ['budget-1'] },
      ),
    );

    expect(
      createGoal(dayOfPeriod(periodAtOffset(2), 15), 692.5),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_BASELINE_RECALCULATION_FAILED',
      loggingContext: {
        partialFailure: true,
        affectedBudgetIds: ['budget-1'],
        savingsGoalId: GOAL_ID,
      },
    });
  });
});
