import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { defer, of, Subject, throwError } from 'rxjs';
import { inject, provideZonelessChangeDetection } from '@angular/core';
import type { Session } from '@supabase/supabase-js';
import {
  API_ERROR_CODES,
  type SavingsGoal,
  type SavingsGoalDeleteResponse,
  type SavingsGoalDeletionCommand,
  type SavingsGoalDeletionImpact,
  type SavingsGoalProgress,
} from 'pulpe-shared';
import { SavingsGoalStore } from './savings-goals-store';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { BudgetApi } from '@core/budget/budget-api';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { ApiClient } from '@core/api/api-client';
import { ApiError } from '@core/api/api-error';
import { AuthStore } from '@core/auth/auth-store';
import { ClientKeyService } from '@core/encryption';
import { Logger } from '@core/logging/logger';
import { PreloadService } from '@core/preload/preload.service';
import { createMockDataCache } from '@core/testing';

const mockCache = createMockDataCache();

const mockBudgetCache = { invalidate: vi.fn() };
const mockTemplateCache = { invalidate: vi.fn() };

function makeGoal(overrides: Partial<SavingsGoal> = {}): SavingsGoal {
  return {
    id: 'goal-1',
    userId: 'user-1',
    name: 'Vacances été 2027',
    startDate: null,
    targetAmount: 3000,
    targetDate: '2027-08-01',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as SavingsGoal;
}

function makeProgress(
  overrides: Partial<SavingsGoalProgress> = {},
): SavingsGoalProgress {
  return {
    goalId: 'goal-1',
    status: 'ACTIVE',
    startDate: null,
    targetAmount: 3000,
    targetDate: '2027-08-01',
    plannedCumulative: 1200,
    plannedProjection: 1200,
    confirmed: 900,
    initialAmount: 0,
    achievementPercent: 30,
    monthsElapsed: 3,
    monthsRemaining: 12,
    isOverdue: false,
    pace: 400,
    confirmedPace: 300,
    required: 175,
    projected: 4500,
    paceStatus: 'on_track',
    suggestCompletion: false,
    linkedLineCount: 2,
    cumulativeGap: 300,
    estimatedCompletion: { month: 6, year: 2027 },
    months: [],
    originalTargetAmount: null,
    originalCurrency: null,
    targetCurrency: null,
    exchangeRate: null,
    ...overrides,
  };
}

function makeDeletionImpact(): SavingsGoalDeletionImpact {
  return {
    goalId: 'goal-1',
    summary: {
      templateLineCount: 0,
      templateLineTotal: 0,
      budgetCount: 0,
      budgetLineCount: 0,
      budgetLineTotal: 0,
      transactionCount: 0,
      transactionTotal: 0,
      withdrawalCount: 0,
      withdrawalTotal: 0,
    },
    templateLines: [],
    budgets: [],
    withdrawals: [],
    revision: {
      templateLines: [],
      budgetLines: [],
      transactions: [],
    },
  };
}

const deletionCommand: SavingsGoalDeletionCommand = {
  mode: 'goal_only',
  revision: makeDeletionImpact().revision,
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('SavingsGoalStore', () => {
  let store: SavingsGoalStore;
  let mockApi: Partial<SavingsGoalApi>;

  const goals: SavingsGoal[] = [
    makeGoal({ id: 'goal-1', name: 'Vacances', status: 'ACTIVE' }),
    makeGoal({ id: 'goal-2', name: 'Voiture', status: 'PAUSED' }),
  ];

  beforeEach(() => {
    mockCache.get.mockReturnValue(null);
    mockCache.set.mockClear();
    mockCache.invalidate.mockClear();
    mockBudgetCache.invalidate.mockClear();
    mockTemplateCache.invalidate.mockClear();
    mockCache.deduplicate.mockImplementation(
      (_key: string[], fn: () => Promise<unknown>) => fn(),
    );

    mockApi = {
      getAll$: vi.fn().mockReturnValue(of({ data: goals, success: true })),
      getProgress$: vi
        .fn()
        .mockReturnValue(of({ data: makeProgress(), success: true })),
      getContributions$: vi
        .fn()
        .mockReturnValue(of({ data: [], success: true })),
      getWithdrawals$: vi
        .fn()
        .mockReturnValue(of({ data: [], planned: [], success: true })),
      create$: vi.fn(),
      update$: vi.fn(),
      getFutureLines$: vi.fn().mockReturnValue(of({ data: [], success: true })),
      getDeletionImpact$: vi
        .fn()
        .mockReturnValue(of({ data: makeDeletionImpact(), success: true })),
      applyDeletion$: vi
        .fn()
        .mockReturnValue(of({ success: true, message: 'deleted' })),
      applyPlan$: vi.fn().mockReturnValue(
        of({
          data: { updatedLines: [], touchedBudgetIds: [] },
          success: true,
        }),
      ),
      cache: mockCache as unknown as SavingsGoalApi['cache'],
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        SavingsGoalStore,
        { provide: SavingsGoalApi, useValue: mockApi },
        { provide: BudgetApi, useValue: { cache: mockBudgetCache } },
        {
          provide: BudgetTemplatesApi,
          useValue: { cache: mockTemplateCache },
        },
      ],
    });

    store = TestBed.inject(SavingsGoalStore);
  });

  it('loads goals and computes goals/isEmpty', async () => {
    await settle();
    expect(store.goals().length).toBe(2);
    expect(store.isEmpty()).toBe(false);
  });

  it('isEmpty is true when there are no goals', async () => {
    mockApi.getAll$ = vi.fn().mockReturnValue(of({ data: [], success: true }));
    store = TestBed.inject(SavingsGoalStore);
    await settle();
    expect(store.isEmpty()).toBe(true);
  });

  it('addGoal creates via API and appends to state', async () => {
    const created = makeGoal({ id: 'goal-3', name: 'Mariage' });
    mockApi.create$ = vi
      .fn()
      .mockReturnValue(of({ data: created, success: true }));
    await settle();

    const result = await store.addGoal({
      name: 'Mariage',
      targetAmount: 5000,
      targetDate: '2028-06-01',
      status: 'ACTIVE',
    });

    expect(result.id).toBe('goal-3');
    expect(store.goals().some((g) => g.id === 'goal-3')).toBe(true);
  });

  it('addGoal throws when the API fails', async () => {
    mockApi.create$ = vi
      .fn()
      .mockReturnValue(throwError(() => new Error('create failed')));
    await settle();
    await expect(
      store.addGoal({
        name: 'X',
        targetAmount: 1,
        targetDate: '2099-01-01',
        status: 'ACTIVE',
      }),
    ).rejects.toThrow();
  });

  it('addGoal invalidates committed data after a baseline recalculation failure', async () => {
    mockApi.create$ = vi
      .fn()
      .mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Goal and baseline committed but recalculation failed',
              'ERR_SAVINGS_GOAL_BASELINE_RECALCULATION_FAILED',
              500,
              null,
            ),
        ),
      );
    await settle();

    await expect(
      store.addGoal({
        name: 'Maison',
        targetAmount: 100_000,
        targetDate: '2030-05-15',
        status: 'ACTIVE',
        monthlyContribution: 2083.34,
      }),
    ).rejects.toThrow();

    expect(mockCache.invalidate).toHaveBeenCalledWith(['savings-goals']);
    expect(mockBudgetCache.invalidate).toHaveBeenCalledWith(['budget']);
    expect(mockTemplateCache.invalidate).toHaveBeenCalledWith(['templates']);
  });

  it('editGoal updates a goal (status change) and persists the result', async () => {
    const updated = makeGoal({ id: 'goal-1', status: 'COMPLETED' });
    mockApi.update$ = vi
      .fn()
      .mockReturnValue(of({ data: updated, success: true }));
    await settle();

    await store.editGoal('goal-1', { status: 'COMPLETED' });

    expect(mockApi.update$).toHaveBeenCalledWith('goal-1', {
      status: 'COMPLETED',
    });
    expect(store.goals().find((g) => g.id === 'goal-1')?.status).toBe(
      'COMPLETED',
    );
  });

  it('editGoal preserves explicit nullable interval clears', async () => {
    const updated = makeGoal({
      id: 'goal-1',
      startDate: null,
      targetAmount: null,
      targetDate: null,
    });
    mockApi.update$ = vi
      .fn()
      .mockReturnValue(of({ data: updated, success: true }));
    await settle();

    const clears = {
      startDate: null,
      targetAmount: null,
      targetDate: null,
    };
    await store.editGoal('goal-1', clears);

    expect(mockApi.update$).toHaveBeenCalledWith('goal-1', clears);
    expect(store.goals().find((goal) => goal.id === 'goal-1')).toMatchObject(
      clears,
    );
  });

  it('keeps reconciliation wire-only and invalidates budget data', async () => {
    const updated = makeGoal({ id: 'goal-1', targetDate: '2027-07-24' });
    mockApi.update$ = vi
      .fn()
      .mockReturnValue(of({ data: updated, success: true }));
    await settle();

    const updates = {
      name: 'Vacances avancées',
      targetDate: '2027-07-24',
      reconciliation: {
        mode: 'freeze' as const,
        budgetLineIds: ['00000000-0000-4000-8000-000000000101'],
      },
    };
    const promise = store.editGoal('goal-1', updates);

    expect(store.goals().find((goal) => goal.id === 'goal-1')).toMatchObject({
      name: 'Vacances avancées',
      targetDate: '2027-07-24',
    });
    expect(
      store.goals().find((goal) => goal.id === 'goal-1'),
    ).not.toHaveProperty('reconciliation');

    await promise;

    expect(mockApi.update$).toHaveBeenCalledWith('goal-1', updates);
    expect(mockCache.invalidate).toHaveBeenCalledWith(['savings-goals']);
    expect(mockBudgetCache.invalidate).toHaveBeenCalledWith(['budget']);
  });

  it('loads a deadline preview without replacing the status-stop cache', async () => {
    const line = {
      budgetLineId: '00000000-0000-4000-8000-000000000101',
      amount: 250,
      month: 8,
      year: 2027,
    };
    mockApi.getFutureLines$ = vi
      .fn()
      .mockReturnValue(of({ data: [line], success: true }));

    const result = await store.fetchFutureLines('goal-1', '2027-07-24');

    expect(result).toEqual([line]);
    expect(mockApi.getFutureLines$).toHaveBeenCalledWith(
      'goal-1',
      '2027-07-24',
    );
    expect(mockCache.set).not.toHaveBeenCalledWith(
      ['savings-goals', 'future-lines', 'goal-1'],
      expect.anything(),
    );
  });

  it('invalidates committed reconciliation data after recalculation fails', async () => {
    mockApi.update$ = vi
      .fn()
      .mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Committed but recalc failed',
              'ERR_SAVINGS_GOAL_RECONCILIATION_RECALCULATION_FAILED',
              500,
              null,
            ),
        ),
      );

    await expect(
      store.editGoal('goal-1', {
        targetDate: '2027-07-24',
        reconciliation: {
          mode: 'remove',
          budgetLineIds: ['00000000-0000-4000-8000-000000000101'],
        },
      }),
    ).rejects.toThrow();

    expect(mockApi.update$).toHaveBeenCalledOnce();
    expect(mockCache.invalidate).toHaveBeenCalledWith(['savings-goals']);
    expect(mockBudgetCache.invalidate).toHaveBeenCalledWith(['budget']);
  });

  it('editGoal rolls back the optimistic change on error', async () => {
    mockApi.update$ = vi
      .fn()
      .mockReturnValue(throwError(() => new Error('update failed')));
    await settle();

    await expect(
      store.editGoal('goal-1', { status: 'PAUSED' }),
    ).rejects.toThrow();
    expect(store.goals().find((g) => g.id === 'goal-1')?.status).toBe('ACTIVE');
  });

  it('fetchDeletionImpact always requests a fresh impact', async () => {
    const impact = await store.fetchDeletionImpact('goal-1');

    expect(mockApi.getDeletionImpact$).toHaveBeenCalledWith('goal-1');
    expect(impact.revision).toEqual(deletionCommand.revision);
  });

  it('deleteGoal keeps the goal until the deletion commits', async () => {
    const response = new Subject<SavingsGoalDeleteResponse>();
    mockApi.applyDeletion$ = vi.fn().mockReturnValue(response);
    await settle();
    store.setSelectedGoalId('goal-2');
    await settle();
    expect(store.selectedGoal()?.id).toBe('goal-2');

    const promise = store.deleteGoal('goal-2', deletionCommand);
    expect(store.goals().some((goal) => goal.id === 'goal-2')).toBe(true);
    expect(store.selectedGoal()?.id).toBe('goal-2');

    response.next({ success: true, message: 'deleted' });
    response.complete();
    await promise;

    expect(mockApi.applyDeletion$).toHaveBeenCalledWith(
      'goal-2',
      deletionCommand,
    );
    expect(store.goals().some((goal) => goal.id === 'goal-2')).toBe(false);
    expect(store.selectedGoal()).toBeNull();
    expect(mockCache.invalidate).toHaveBeenCalledWith(['savings-goals']);
    expect(mockBudgetCache.invalidate).toHaveBeenCalledWith(['budget']);
    expect(mockTemplateCache.invalidate).toHaveBeenCalledWith(['templates']);
  });

  it('deleteGoal preserves the goal when the displayed impact changed', async () => {
    mockApi.applyDeletion$ = vi
      .fn()
      .mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Impact changed',
              'ERR_SAVINGS_GOAL_DELETION_IMPACT_CHANGED',
              409,
              null,
            ),
        ),
      );
    await settle();
    store.setSelectedGoalId('goal-2');

    await expect(store.deleteGoal('goal-2', deletionCommand)).rejects.toThrow(
      'Impact changed',
    );

    expect(store.goals().some((goal) => goal.id === 'goal-2')).toBe(true);
    expect(store.selectedGoal()?.id).toBe('goal-2');
    expect(mockBudgetCache.invalidate).not.toHaveBeenCalled();
    expect(mockTemplateCache.invalidate).not.toHaveBeenCalled();
  });

  it('deleteGoal settles an already absent goal as a terminal success', async () => {
    mockApi.applyDeletion$ = vi
      .fn()
      .mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Goal already absent',
              API_ERROR_CODES.SAVINGS_GOAL_NOT_FOUND,
              404,
              null,
            ),
        ),
      );
    await settle();
    store.setSelectedGoalId('goal-2');

    await expect(
      store.deleteGoal('goal-2', deletionCommand),
    ).resolves.toBeUndefined();

    expect(store.goals().some((goal) => goal.id === 'goal-2')).toBe(false);
    expect(store.selectedGoal()).toBeNull();
    expect(mockCache.invalidate).toHaveBeenCalledOnce();
    expect(mockCache.invalidate).toHaveBeenCalledWith(['savings-goals']);
    expect(mockBudgetCache.invalidate).toHaveBeenCalledOnce();
    expect(mockBudgetCache.invalidate).toHaveBeenCalledWith(['budget']);
    expect(mockTemplateCache.invalidate).toHaveBeenCalledOnce();
    expect(mockTemplateCache.invalidate).toHaveBeenCalledWith(['templates']);
  });

  it('deleteGoal settles a committed deletion when recalculation fails', async () => {
    mockApi.applyDeletion$ = vi
      .fn()
      .mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Deletion committed',
              'ERR_SAVINGS_GOAL_DELETION_RECALCULATION_FAILED',
              500,
              null,
            ),
        ),
      );
    await settle();
    store.setSelectedGoalId('goal-2');

    await expect(store.deleteGoal('goal-2', deletionCommand)).rejects.toThrow(
      'Deletion committed',
    );

    expect(store.goals().some((goal) => goal.id === 'goal-2')).toBe(false);
    expect(store.selectedGoal()).toBeNull();
    expect(mockCache.invalidate).toHaveBeenCalledWith(['savings-goals']);
    expect(mockBudgetCache.invalidate).toHaveBeenCalledWith(['budget']);
    expect(mockTemplateCache.invalidate).toHaveBeenCalledWith(['templates']);
  });

  it('applyPlan invalidates budget and goal caches after success', async () => {
    await store.applyPlan('goal-1', {
      monthAdjustments: [],
      missingMonthAdjustments: [{ month: 8, year: 2026, amount: 1000 }],
    });

    expect(mockBudgetCache.invalidate).toHaveBeenCalledWith(['budget']);
    expect(mockCache.invalidate).toHaveBeenCalledWith(['savings-goals']);
  });

  it('applyPlan invalidates budget and goal caches after partial failure', async () => {
    mockApi.applyPlan$ = vi
      .fn()
      .mockReturnValue(throwError(() => new Error('apply failed')));

    await expect(
      store.applyPlan('goal-1', {
        monthAdjustments: [],
        missingMonthAdjustments: [{ month: 8, year: 2026, amount: 1000 }],
      }),
    ).rejects.toThrow('apply failed');

    expect(mockBudgetCache.invalidate).toHaveBeenCalledWith(['budget']);
    expect(mockCache.invalidate).toHaveBeenCalledWith(['savings-goals']);
  });

  it('refresh reloads the resource', async () => {
    await settle();
    const reloadSpy = vi.spyOn(store.savingsGoals, 'reload');
    store.refresh();
    expect(reloadSpy).toHaveBeenCalled();
  });

  it('loads progress for the selected goal via getProgress$', async () => {
    await settle();
    expect(store.progress()).toBeNull();

    store.setSelectedGoalId('goal-1');
    await settle();

    expect(mockApi.getProgress$).toHaveBeenCalledWith('goal-1');
    expect(store.progress()?.achievementPercent).toBe(30);
  });

  it('reports progress loading again while reloading an existing value', async () => {
    await settle();
    store.setSelectedGoalId('goal-1');
    await settle();
    expect(store.progress()).not.toBeNull();
    expect(store.isProgressLoading()).toBe(false);

    const reloadedProgress = new Subject<{
      data: SavingsGoalProgress;
      success: boolean;
    }>();
    mockApi.getProgress$ = vi.fn().mockReturnValue(reloadedProgress);

    store.reloadProgress();

    expect(store.isProgressLoading()).toBe(true);

    reloadedProgress.next({ data: makeProgress(), success: true });
    reloadedProgress.complete();
    await settle();

    expect(store.isProgressLoading()).toBe(false);
  });

  it('selectedGoal resolves from the loaded list', async () => {
    await settle();
    store.setSelectedGoalId('goal-2');
    expect(store.selectedGoal()?.name).toBe('Voiture');
  });

  it('completeGoal PATCHes status COMPLETED', async () => {
    const updated = makeGoal({ id: 'goal-1', status: 'COMPLETED' });
    mockApi.update$ = vi
      .fn()
      .mockReturnValue(of({ data: updated, success: true }));
    await settle();

    await store.completeGoal('goal-1');

    expect(mockApi.update$).toHaveBeenCalledWith('goal-1', {
      status: 'COMPLETED',
    });
  });

  it('reopenGoal PATCHes status ACTIVE', async () => {
    const updated = makeGoal({ id: 'goal-1', status: 'ACTIVE' });
    mockApi.update$ = vi
      .fn()
      .mockReturnValue(of({ data: updated, success: true }));
    await settle();

    await store.reopenGoal('goal-1');

    expect(mockApi.update$).toHaveBeenCalledWith('goal-1', {
      status: 'ACTIVE',
    });
  });
});

describe('SavingsGoalStore after a PIN change on another device', () => {
  const staleKeyHex = 'a'.repeat(64);
  const newKeyHex = 'b'.repeat(64);
  const contribution = { lineId: 'line-1', name: 'Épargne', amount: 300 };
  const reads: Record<string, unknown> = {
    '/savings-goals': { data: [makeGoal()] },
    '/savings-goals/goal-1/progress': { data: makeProgress() },
    '/savings-goals/goal-1/contributions': { data: [contribution] },
    '/savings-goals/goal-1/withdrawals': { data: [], planned: [] },
  };

  it('should show the amounts the server refused once the new PIN is typed', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        SavingsGoalStore,
        {
          provide: ApiClient,
          useFactory: () => {
            const clientKey = inject(ClientKeyService);
            return {
              get$: (path: string) =>
                defer(() =>
                  clientKey.clientKeyHex() === newKeyHex
                    ? of(reads[path])
                    : throwError(
                        () =>
                          new ApiError(
                            'Key check failed',
                            API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED,
                            400,
                            null,
                          ),
                      ),
                ),
            };
          },
        },
        { provide: Logger, useValue: { debug: vi.fn(), warn: vi.fn() } },
      ],
    });
    const clientKey = TestBed.inject(ClientKeyService);
    clientKey.setDirectKey(staleKeyHex);
    TestBed.inject(AuthStore).set({
      phase: 'authenticated',
      session: {} as Session,
    });
    TestBed.inject(PreloadService);
    const store = TestBed.inject(SavingsGoalStore);
    store.setSelectedGoalId('goal-1');
    await settle();
    expect(store.savingsGoals.status()).toBe('error');
    expect(store.progressError()).toBeInstanceOf(ApiError);
    expect(store.contributions()).toEqual([]);

    clientKey.clear();
    await settle();
    clientKey.setDirectKey(newKeyHex);
    await settle();

    expect(store.selectedGoal()?.targetAmount).toBe(3000);
    expect(store.progress()?.confirmed).toBe(900);
    expect(store.contributions()).toEqual([contribution]);
    expect(store.withdrawalsError()).toBeUndefined();
    clientKey.clear();
  });
});
