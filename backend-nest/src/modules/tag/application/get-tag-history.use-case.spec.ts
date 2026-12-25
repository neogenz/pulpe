import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { SupabaseTagRepository } from '../infrastructure/persistence/supabase-tag.repository';
import { GetTagHistoryUseCase } from './get-tag-history.use-case';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
} from '@/test/test-mocks';

const user = createMockAuthenticatedUser();

describe('GetTagHistoryUseCase', () => {
  let repo: SupabaseTagRepository;
  let useCase: GetTagHistoryUseCase;

  beforeEach(() => {
    repo = {
      findAll: mock(),
      findById: mock().mockResolvedValue({ id: 'tag-1' }),
      findHistoryContributions: mock().mockResolvedValue({
        planned: [],
        actual: [],
      }),
      insert: mock(),
      update: mock(),
      delete: mock(),
    } as unknown as SupabaseTagRepository;
    useCase = new GetTagHistoryUseCase(repo, createMockPinoLogger());
  });

  it('builds a chronological multi-year window with zero-filled periods', async () => {
    const result = await useCase.execute(
      'tag-1',
      { months: 3, endMonth: 1, endYear: 2027 },
      user,
    );

    expect(result.periods).toEqual([
      { month: 11, year: 2026, plannedAmount: 0, actualAmount: 0 },
      { month: 12, year: 2026, plannedAmount: 0, actualAmount: 0 },
      { month: 1, year: 2027, plannedAmount: 0, actualAmount: 0 },
    ]);
    expect(repo.findHistoryContributions).toHaveBeenCalledWith(
      'tag-1',
      { month: 11, year: 2026 },
      { month: 1, year: 2027 },
    );
  });

  it('aggregates direct planned and actual contributions with zeros in the average', async () => {
    (
      repo.findHistoryContributions as ReturnType<typeof mock>
    ).mockResolvedValue({
      planned: [
        { month: 5, year: 2026, amount: 100 },
        { month: 5, year: 2026, amount: 50 },
      ],
      actual: [
        { month: 5, year: 2026, amount: 200 },
        { month: 7, year: 2026, amount: 100 },
      ],
    });

    const result = await useCase.execute(
      'tag-1',
      { months: 3, endMonth: 7, endYear: 2026 },
      user,
    );

    expect(result.periods).toEqual([
      { month: 5, year: 2026, plannedAmount: 150, actualAmount: 200 },
      { month: 6, year: 2026, plannedAmount: 0, actualAmount: 0 },
      { month: 7, year: 2026, plannedAmount: 0, actualAmount: 100 },
    ]);
    expect(result.totalPlanned).toBe(150);
    expect(result.totalActual).toBe(300);
    expect(result.monthlyAverageActual).toBe(100);
    expect(result.actualToPlannedPercent).toBe(200);
  });

  it('returns a null ratio when total planned is zero', async () => {
    (
      repo.findHistoryContributions as ReturnType<typeof mock>
    ).mockResolvedValue({
      planned: [],
      actual: [{ month: 7, year: 2026, amount: 50 }],
    });

    const result = await useCase.execute(
      'tag-1',
      { months: 3, endMonth: 7, endYear: 2026 },
      user,
    );

    expect(result.actualToPlannedPercent).toBeNull();
  });

  it('does not read contributions when the tag is missing or foreign', async () => {
    const notFound = new Error('TAG_NOT_FOUND');
    (repo.findById as ReturnType<typeof mock>).mockRejectedValue(notFound);

    await expect(
      useCase.execute(
        'foreign-tag',
        { months: 3, endMonth: 7, endYear: 2026 },
        user,
      ),
    ).rejects.toThrow(notFound);
    expect(repo.findHistoryContributions).not.toHaveBeenCalled();
  });
});
