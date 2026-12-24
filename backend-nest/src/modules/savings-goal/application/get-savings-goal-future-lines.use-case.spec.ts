import { beforeEach, describe, expect, it, jest } from 'bun:test';
import { Buffer } from 'node:buffer';
import { Test } from '@nestjs/testing';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  getBudgetPeriodForDate,
  parseIsoDateLocal,
  periodIndex,
} from 'pulpe-shared';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import { GetSavingsGoalFutureLinesUseCase } from './get-savings-goal-future-lines.use-case';

const user: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

function periodFromIndex(index: number): { month: number; year: number } {
  const year = Math.floor((index - 1) / 12);
  return { month: index - year * 12, year };
}

describe('GetSavingsGoalFutureLinesUseCase (PUL-285 CA5/CA9)', () => {
  let useCase: GetSavingsGoalFutureLinesUseCase;
  let repo: Record<string, ReturnType<typeof jest.fn>>;
  let currentIndex: number;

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

  beforeEach(async () => {
    const now = new Date();
    currentIndex = now.getFullYear() * 12 + now.getMonth() + 1;
    repo = {
      findById: jest.fn().mockResolvedValue({ id: 'goal-1' }),
      findLinkedSavingLines: jest.fn().mockResolvedValue([]),
      findLinkedContributions: jest
        .fn()
        .mockResolvedValue({ lines: [], transactions: [] }),
    };

    const module = await Test.createTestingModule({
      providers: [
        GetSavingsGoalFutureLinesUseCase,
        { provide: SupabaseSavingsGoalRepository, useValue: repo },
      ],
    }).compile();
    useCase = module.get(GetSavingsGoalFutureLinesUseCase);
  });

  it('should keep only unchecked, non-adjusted lines of the current cycle and beyond, sorted by period', async () => {
    const past = line(-1);
    const checked = line(1, { checkedAt: '2026-07-01T00:00:00Z' });
    const adjusted = line(2, { isManuallyAdjusted: true });
    const current = line(0);
    const future = line(3);
    repo.findLinkedSavingLines.mockResolvedValue([
      future,
      past,
      checked,
      adjusted,
      current,
    ]);

    const result = await useCase.execute('goal-1', user);

    expect(result.map((item) => item.id)).toEqual([current.id, future.id]);
    expect(repo.findLinkedSavingLines).toHaveBeenCalledWith('goal-1');
    expect(repo.findLinkedContributions).not.toHaveBeenCalled();
  });

  it('should include lines generated beyond the goal target date (no deadline bound)', async () => {
    const farFuture = line(60);
    repo.findLinkedSavingLines.mockResolvedValue([farFuture]);

    const result = await useCase.execute('goal-1', user);

    expect(result).toEqual([farFuture]);
  });

  it('previews only candidates strictly after the proposed payDay-aware target period', async () => {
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
    repo.findLinkedSavingLines.mockResolvedValue([afterTarget, atTarget]);

    const result = await useCase.execute('goal-1', payDayUser, targetDate);

    expect(result.map((item) => item.id)).toEqual(['after-target']);
    expect(repo.findLinkedSavingLines).toHaveBeenCalledTimes(1);
  });
});
