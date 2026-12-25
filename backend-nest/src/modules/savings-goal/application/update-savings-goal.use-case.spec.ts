import { getLoggerToken } from 'nestjs-pino';
import { beforeEach, describe, expect, it, jest } from 'bun:test';
import { Buffer } from 'node:buffer';
import { Test } from '@nestjs/testing';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { savingsGoalLedger } from '@/test/fixtures/savings-goal-ledger.fixture';
import { UpdateSavingsGoalUseCase } from './update-savings-goal.use-case';

const user: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const { goal } = savingsGoalLedger({
  goal: { targetAmount: 100_000, targetDate: '2030-05-15' },
});

/** An unchecked prévision after the deadline the tests move to. */
const eligibleLine = {
  id: '11111111-2222-4333-8444-555555555555',
  amount: 500,
  kind: 'saving' as const,
  checkedAt: null,
  isManuallyAdjusted: false,
  month: 4,
  year: 2030,
};

describe('UpdateSavingsGoalUseCase', () => {
  let useCase: UpdateSavingsGoalUseCase;
  let repo: {
    findLedger: ReturnType<typeof jest.fn>;
    update: ReturnType<typeof jest.fn>;
    reconcileTargetDate: ReturnType<typeof jest.fn>;
  };
  let recalculate: ReturnType<typeof jest.fn>;

  beforeEach(async () => {
    repo = {
      findLedger: jest.fn().mockResolvedValue(savingsGoalLedger({ goal })),
      update: jest.fn().mockResolvedValue(goal),
      reconcileTargetDate: jest.fn().mockResolvedValue({
        goal,
        touchedBudgetIds: [],
      }),
    };
    recalculate = jest.fn().mockResolvedValue(undefined);

    const module = await Test.createTestingModule({
      providers: [
        UpdateSavingsGoalUseCase,
        { provide: SupabaseSavingsGoalRepository, useValue: repo },
        {
          provide: RecalculateBudgetBalancesUseCase,
          useValue: { recalculate },
        },
        {
          provide: getLoggerToken(UpdateSavingsGoalUseCase.name),
          useValue: { info: jest.fn() },
        },
      ],
    }).compile();
    useCase = module.get(UpdateSavingsGoalUseCase);
  });

  it('should carry an explicit 0 through — clearing the initial amount is a change, not an omission', async () => {
    // The load-bearing guard is `!== undefined`: a truthiness check would drop
    // 0 and the erase would fail silently, leaving the old ciphertext in place.
    await useCase.execute('goal-1', { initialAmount: 0 }, user);

    expect(repo.update).toHaveBeenCalledWith('goal-1', { initialAmount: 0 });
  });

  it('should leave the column alone when initialAmount is omitted', async () => {
    await useCase.execute('goal-1', { status: 'PAUSED' }, user);

    const patch = repo.update.mock.calls[0][1];
    expect('initialAmount' in patch).toBe(false);
    expect(patch).toEqual({ status: 'PAUSED' });
    expect(repo.findLedger).not.toHaveBeenCalled();
  });

  it('should forward a positive initial amount', async () => {
    await useCase.execute('goal-1', { initialAmount: 5000 }, user);

    expect(repo.update).toHaveBeenCalledWith('goal-1', { initialAmount: 5000 });
  });

  it('forwards explicit nulls while preserving omitted interval fields', async () => {
    await useCase.execute(
      'goal-1',
      { startDate: null, targetAmount: null, targetDate: null },
      user,
    );

    expect(repo.update).toHaveBeenCalledWith('goal-1', {
      startDate: null,
      targetAmount: null,
      targetDate: null,
    });
  });

  it('rejects a partial patch whose merged interval starts after its deadline', async () => {
    repo.findLedger.mockResolvedValue(
      savingsGoalLedger({ goal: { ...goal, startDate: '2030-01-01' } }),
    );

    await expect(
      useCase.execute('goal-1', { startDate: '2030-06-01' }, user),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('requires a decision before advancing a deadline with eligible lines', async () => {
    repo.findLedger.mockResolvedValue(
      savingsGoalLedger({ goal, lines: [eligibleLine] }),
    );

    await expect(
      useCase.execute('goal-1', { targetDate: '2030-03-15' }, user),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_RECONCILIATION_REQUIRED',
    });
    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.reconcileTargetDate).not.toHaveBeenCalled();
  });

  it('reconciles the exact preview decision and the whole patch atomically', async () => {
    const lineId = eligibleLine.id;
    repo.findLedger.mockResolvedValue(
      savingsGoalLedger({ goal, lines: [eligibleLine] }),
    );
    repo.reconcileTargetDate.mockResolvedValue({
      goal: { ...goal, name: 'Maison proche', targetDate: '2030-03-15' },
      touchedBudgetIds: ['budget-1'],
    });

    const result = await useCase.execute(
      'goal-1',
      {
        name: 'Maison proche',
        targetAmount: 80_000,
        targetDate: '2030-03-15',
        reconciliation: { mode: 'freeze', budgetLineIds: [lineId] },
      },
      user,
    );

    expect(result.name).toBe('Maison proche');
    expect(repo.reconcileTargetDate).toHaveBeenCalledWith(
      'goal-1',
      expect.objectContaining({
        patch: {
          name: 'Maison proche',
          targetAmount: 80_000,
          targetDate: '2030-03-15',
        },
        reconciliation: { mode: 'freeze', budgetLineIds: [lineId] },
        expectedTargetDate: '2030-05-15',
      }),
    );
    expect(repo.update).not.toHaveBeenCalled();
    expect(recalculate).toHaveBeenCalledWith(['budget-1']);
  });

  it.each([
    ['later', goal, '2030-06-15'],
    ['identical', goal, '2030-05-15'],
    ['removed', goal, null],
    ['added to undated', { ...goal, targetDate: null }, '2030-05-15'],
  ] as const)(
    'uses the ordinary PATCH when the target date is %s',
    async (_label, currentGoal, targetDate) => {
      repo.findLedger.mockResolvedValue(
        savingsGoalLedger({
          goal: currentGoal,
          lines: [{ ...eligibleLine, month: 12 }],
        }),
      );

      await useCase.execute('goal-1', { targetDate }, user);

      expect(repo.update).toHaveBeenCalledWith('goal-1', { targetDate });
      expect(repo.reconcileTargetDate).not.toHaveBeenCalled();
    },
  );

  it('uses the ordinary PATCH when an earlier ISO date stays in the same payDay-aware period', async () => {
    repo.findLedger.mockResolvedValue(
      savingsGoalLedger({ goal, lines: [{ ...eligibleLine, month: 6 }] }),
    );

    await useCase.execute(
      'goal-1',
      { targetDate: '2030-04-26' },
      { ...user, payDayOfMonth: 25 },
    );

    expect(repo.update).toHaveBeenCalledWith('goal-1', {
      targetDate: '2030-04-26',
    });
    expect(repo.reconcileTargetDate).not.toHaveBeenCalled();
  });

  it('reconciles an earlier deadline with an empty internal snapshot', async () => {
    await useCase.execute('goal-1', { targetDate: '2030-03-15' }, user);

    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.reconcileTargetDate).toHaveBeenCalledWith('goal-1', {
      patch: { targetDate: '2030-03-15' },
      reconciliation: { mode: 'freeze', budgetLineIds: [] },
      expectedTargetDate: '2030-05-15',
    });
    expect(recalculate).toHaveBeenCalledWith([]);
  });

  it('reports recalculation failure as critical after the transaction committed', async () => {
    const lineId = eligibleLine.id;
    repo.findLedger.mockResolvedValue(
      savingsGoalLedger({ goal, lines: [eligibleLine] }),
    );
    repo.reconcileTargetDate.mockResolvedValue({
      goal: { ...goal, targetDate: '2030-03-15' },
      touchedBudgetIds: ['budget-1'],
    });
    recalculate.mockRejectedValue(new Error('down'));

    await expect(
      useCase.execute(
        'goal-1',
        {
          targetDate: '2030-03-15',
          reconciliation: { mode: 'remove', budgetLineIds: [lineId] },
        },
        user,
      ),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_RECONCILIATION_RECALCULATION_FAILED',
      loggingContext: {
        partialFailure: true,
        affectedBudgetIds: ['budget-1'],
      },
    });
  });
});
