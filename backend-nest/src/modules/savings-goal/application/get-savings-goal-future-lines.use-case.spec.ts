import { describe, expect, it, mock } from 'bun:test';
import {
  getBudgetPeriodForDate,
  parseIsoDateLocal,
  periodIndex,
} from 'pulpe-shared';
import type { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import { savingsGoalLedger } from '@/test/fixtures/savings-goal-ledger.fixture';
import { GetSavingsGoalFutureLinesUseCase } from './get-savings-goal-future-lines.use-case';
import { createMockAuthenticatedUser } from '@/test/test-mocks';

const user = createMockAuthenticatedUser();

function periodFromIndex(index: number): { month: number; year: number } {
  const year = Math.floor((index - 1) / 12);
  return { month: index - year * 12, year };
}

function build() {
  const now = new Date();
  const currentIndex: number = now.getFullYear() * 12 + now.getMonth() + 1;
  const repo = { findLedger: mock() };
  const useCase = new GetSavingsGoalFutureLinesUseCase(
    repo as unknown as SupabaseSavingsGoalRepository,
  );
  const line = (
    offsetFromCurrent: number,
    overrides: Record<string, unknown> = {},
  ) => ({
    id: `line-${offsetFromCurrent}-${JSON.stringify(overrides)}`,
    amount: 100,
    kind: 'saving' as const,
    checkedAt: null,
    isManuallyAdjusted: false,
    ...periodFromIndex(currentIndex + offsetFromCurrent),
    ...overrides,
  });
  return { repo, useCase, line };
}

describe('GetSavingsGoalFutureLinesUseCase (PUL-285 CA5/CA9)', () => {
  it('should keep only unchecked, non-adjusted lines of the current cycle and beyond, sorted by period', async () => {
    const { repo, useCase, line } = build();

    const past = line(-1);
    const checked = line(1, { checkedAt: '2026-07-01T00:00:00Z' });
    const adjusted = line(2, { isManuallyAdjusted: true });
    const current = line(0);
    const future = line(3);
    repo.findLedger.mockResolvedValue(
      savingsGoalLedger({ lines: [future, past, checked, adjusted, current] }),
    );

    const result = await useCase.execute('goal-1', user);

    expect(result.map((item) => item.id)).toEqual([current.id, future.id]);
    expect(repo.findLedger).toHaveBeenCalledWith('goal-1');
  });

  it('should include lines generated beyond the goal target date (no deadline bound)', async () => {
    const { repo, useCase, line } = build();

    const farFuture = line(60);
    repo.findLedger.mockResolvedValue(
      savingsGoalLedger({ lines: [farFuture] }),
    );

    const result = await useCase.execute('goal-1', user);

    expect(result).toEqual([farFuture]);
  });

  it('previews only candidates strictly after the proposed payDay-aware target period', async () => {
    const { repo, useCase, line } = build();

    const payDayUser = { ...user, payDayOfMonth: 27 };
    const proposedDate = new Date();
    proposedDate.setUTCMonth(proposedDate.getUTCMonth() + 2, 27);
    const targetDate = proposedDate.toISOString().slice(0, 10);
    const targetIndex = periodIndex(
      getBudgetPeriodForDate(parseIsoDateLocal(targetDate), 27),
    );
    const atTarget = {
      ...line(0),
      id: 'at-target',
      ...periodFromIndex(targetIndex),
    };
    const afterTarget = {
      ...line(0),
      id: 'after-target',
      ...periodFromIndex(targetIndex + 1),
    };
    repo.findLedger.mockResolvedValue(
      savingsGoalLedger({ lines: [afterTarget, atTarget] }),
    );

    const result = await useCase.execute('goal-1', payDayUser, targetDate);

    expect(result.map((item) => item.id)).toEqual(['after-target']);
  });
});
