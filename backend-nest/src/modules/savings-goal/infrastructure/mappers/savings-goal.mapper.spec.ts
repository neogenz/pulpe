import { describe, it, expect } from 'bun:test';
import type {
  SavingsGoalPlanMonth,
  SavingsGoalProgressResult,
} from 'pulpe-shared';
import { toProgressApi } from './savings-goal.mapper';
import type { SavingsGoal } from '../../domain/savings-goal.entity';

const base: SavingsGoal = {
  id: 'goal-1',
  userId: 'user-1',
  name: 'Maison',
  startDate: null,
  targetAmount: 5000,
  targetDate: '2099-01-01',
  status: 'ACTIVE',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  initialAmount: null,
};

describe('toProgressApi', () => {
  const computed: SavingsGoalProgressResult = {
    plannedCumulative: 500,
    plannedProjection: 2500,
    confirmed: 350,
    achievementPercent: 35,
    monthsElapsed: 2,
    monthsRemaining: 5,
    isOverdue: false,
    pace: 250,
    confirmedPace: 175,
    required: 130,
    projected: 1225,
    paceStatus: 'behind',
    suggestCompletion: false,
    linkedLineCount: 3,
    cumulativeGap: 150,
    estimatedCompletion: { month: 6, year: 2027 },
    initialAmount: 0,
  };

  const months: SavingsGoalPlanMonth[] = [];

  it('flattens the goal identity fields and spreads every computed metric', () => {
    const progress = toProgressApi({ goal: base, computed, months });

    expect(progress.goalId).toBe(base.id);
    expect(progress.status).toBe('ACTIVE');
    expect(progress.startDate).toBeNull();
    expect(progress.targetAmount).toBe(5000);
    expect(progress.targetDate).toBe('2099-01-01');
    // Every computed metric is passed through unchanged.
    expect(progress).toMatchObject(computed);
    // The timeline is serialized alongside the formulas.
    expect(progress.months).toBe(months);
  });

  it('passes nullable interval fields through without inventing values', () => {
    const progress = toProgressApi({
      goal: {
        ...base,
        startDate: '2026-08-01',
        targetAmount: null,
        targetDate: null,
      },
      computed: {
        ...computed,
        achievementPercent: null,
        monthsRemaining: null,
        required: null,
        projected: null,
        paceStatus: null,
        suggestCompletion: null,
        estimatedCompletion: null,
      },
      months,
    });

    expect(progress.startDate).toBe('2026-08-01');
    expect(progress.targetAmount).toBeNull();
    expect(progress.targetDate).toBeNull();
    expect(progress.achievementPercent).toBeNull();
    expect(progress.monthsRemaining).toBeNull();
  });

  it('mirrors the goal FX door-keepers — all null in v1 (CA6)', () => {
    const progress = toProgressApi({ goal: base, computed, months });

    expect(progress.originalTargetAmount).toBeNull();
    expect(progress.originalCurrency).toBeNull();
    expect(progress.targetCurrency).toBeNull();
    expect(progress.exchangeRate).toBeNull();
  });
});
