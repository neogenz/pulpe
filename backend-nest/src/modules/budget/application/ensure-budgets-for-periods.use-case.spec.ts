import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import { EnsureBudgetsForPeriodsUseCase } from './ensure-budgets-for-periods.use-case';
import type { Budget } from '../domain/budget.entity';

const makeBudget = (id: string, month: number, year: number): Budget => ({
  id,
  userId: 'user-1',
  templateId: 'tpl-1',
  month,
  year,
  description: `Budget ${month}/${year}`,
  endingBalance: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

describe('EnsureBudgetsForPeriodsUseCase', () => {
  let useCase: EnsureBudgetsForPeriodsUseCase;
  let mockRepo: {
    getExistingPeriods: ReturnType<typeof jest.fn>;
    createBudgetsFromTemplate: ReturnType<typeof jest.fn>;
  };

  beforeEach(async () => {
    mockRepo = {
      getExistingPeriods: jest
        .fn()
        .mockResolvedValue(new Map<string, string>()),
      createBudgetsFromTemplate: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        EnsureBudgetsForPeriodsUseCase,
        { provide: SupabaseBudgetRepository, useValue: mockRepo },
        {
          provide: getLoggerToken(EnsureBudgetsForPeriodsUseCase.name),
          useValue: {
            error: () => {},
            warn: () => {},
            info: () => {},
            debug: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(EnsureBudgetsForPeriodsUseCase);
  });

  it('maps an existing period to its budget id without creating anything', async () => {
    mockRepo.getExistingPeriods.mockResolvedValue(
      new Map([['1/2026', 'existing-b']]),
    );

    const result = await useCase.ensureBudgetsForPeriods(
      [{ month: 1, year: 2026 }],
      'tpl-1',
      'user-1',
    );

    expect(result.budgetIdByPeriod.get('1/2026')).toBe('existing-b');
    expect(result.createdBudgets).toHaveLength(0);
    expect(mockRepo.createBudgetsFromTemplate).not.toHaveBeenCalled();
  });

  it('auto-creates a missing period from the default template', async () => {
    mockRepo.createBudgetsFromTemplate.mockResolvedValue([
      makeBudget('new-b', 9, 2026),
    ]);

    const result = await useCase.ensureBudgetsForPeriods(
      [{ month: 9, year: 2026 }],
      'tpl-1',
      'user-1',
    );

    expect(mockRepo.createBudgetsFromTemplate).toHaveBeenCalledWith({
      userId: 'user-1',
      templateId: 'tpl-1',
      periods: [{ month: 9, year: 2026, description: 'Budget 9/2026' }],
    });
    expect(result.budgetIdByPeriod.get('9/2026')).toBe('new-b');
    expect(result.createdBudgets).toHaveLength(1);
    expect(result.skippedMonths).toHaveLength(0);
  });

  it('reuses the created budget on retry instead of duplicating the period', async () => {
    mockRepo.getExistingPeriods
      .mockResolvedValueOnce(new Map())
      .mockResolvedValueOnce(new Map([['9/2026', 'new-b']]));
    mockRepo.createBudgetsFromTemplate.mockResolvedValue([
      makeBudget('new-b', 9, 2026),
    ]);
    const periods = [{ month: 9, year: 2026 }];

    const first = await useCase.ensureBudgetsForPeriods(
      periods,
      'tpl-1',
      'user-1',
    );
    const retry = await useCase.ensureBudgetsForPeriods(
      periods,
      'tpl-1',
      'user-1',
    );

    expect(first.createdBudgets).toHaveLength(1);
    expect(retry.createdBudgets).toHaveLength(0);
    expect(retry.budgetIdByPeriod.get('9/2026')).toBe('new-b');
    expect(mockRepo.createBudgetsFromTemplate).toHaveBeenCalledTimes(1);
  });

  it('creates every distinct missing period in one batch and maps them all', async () => {
    mockRepo.getExistingPeriods.mockResolvedValue(
      new Map([['9/2026', 'existing-b']]),
    );
    mockRepo.createBudgetsFromTemplate.mockResolvedValue([
      makeBudget('new-10', 10, 2026),
      makeBudget('new-11', 11, 2026),
    ]);

    const result = await useCase.ensureBudgetsForPeriods(
      [
        { month: 9, year: 2026 },
        { month: 10, year: 2026 },
        { month: 11, year: 2026 },
        { month: 10, year: 2026 },
      ],
      'tpl-1',
      'user-1',
    );

    expect(mockRepo.createBudgetsFromTemplate).toHaveBeenCalledTimes(1);
    expect(mockRepo.createBudgetsFromTemplate.mock.calls[0][0].periods).toEqual(
      [
        { month: 10, year: 2026, description: 'Budget 10/2026' },
        { month: 11, year: 2026, description: 'Budget 11/2026' },
      ],
    );
    expect(Object.fromEntries(result.budgetIdByPeriod)).toEqual({
      '9/2026': 'existing-b',
      '10/2026': 'new-10',
      '11/2026': 'new-11',
    });
  });

  it('skips a missing period when there is no default template', async () => {
    const result = await useCase.ensureBudgetsForPeriods(
      [{ month: 9, year: 2026 }],
      null,
      'user-1',
    );

    expect(result.skippedMonths).toEqual([{ month: 9, year: 2026 }]);
    expect(result.budgetIdByPeriod.size).toBe(0);
    expect(mockRepo.createBudgetsFromTemplate).not.toHaveBeenCalled();
  });

  it('returns an empty result without querying for an empty period list', async () => {
    const result = await useCase.ensureBudgetsForPeriods([], 'tpl-1', 'user-1');

    expect(result.budgetIdByPeriod.size).toBe(0);
    expect(result.createdBudgets).toHaveLength(0);
    expect(result.skippedMonths).toHaveLength(0);
    expect(mockRepo.getExistingPeriods).not.toHaveBeenCalled();
  });
});
