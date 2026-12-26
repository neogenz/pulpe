import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { API_ERROR_CODES, type BudgetDeletionImpact } from 'pulpe-shared';

import { BudgetDetailsStore } from './budget-details-store';
import { TransactionImportApi } from '../transaction-import/transaction-import-api';
import { BudgetApi } from '@core/budget/budget-api';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { MoneyCache } from '@core/cache/money-cache';
import { ApiError } from '@core/api/api-error';
import { Logger } from '@core/logging/logger';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import {
  createMockBudget,
  createMockBudgetDetails,
} from '../../../../testing/mock-factories';

/**
 * PUL-361 — "Supprimer ce mois". The store owns the future-month gate and the
 * order of the cache work around a delete, so these run the real store.
 */
describe('BudgetDetailsStore — delete a future month (PUL-361)', () => {
  const VIEWED_ID = 'budget-viewed';
  const OTHER_ID = 'budget-other';

  const NO_LINKS_IMPACT: BudgetDeletionImpact = {
    forecastCount: 4,
    movementCount: 2,
    links: {
      spreadForecasts: 0,
      savingsGoalForecasts: 0,
      savingsWithdrawalForecasts: 0,
      savingsWithdrawalMovements: 0,
    },
  };

  const flush = async (ready: () => boolean): Promise<void> => {
    // The system clock is frozen, so poll by attempts rather than by elapsed time.
    for (let attempt = 0; attempt < 200; attempt++) {
      if (ready()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error('store did not stabilize in time');
  };

  /** Today is frozen, and the store is built after it, so the live period is fixed. */
  const setup = async (options: {
    today: Date;
    payDay: number;
    viewed: { month: number; year: number };
  }) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(options.today);

    const otherBudget = createMockBudget({
      id: OTHER_ID,
      month: 1,
      year: 2020,
    });
    const viewedBudget = createMockBudget({
      id: VIEWED_ID,
      month: options.viewed.month,
      year: options.viewed.year,
    });
    const budgetApi = {
      getBudgetWithDetails$: vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: viewedBudget,
            budgetLines: [],
            transactions: [],
          }),
        ),
      ),
      getAllBudgets$: vi.fn().mockReturnValue(of([otherBudget, viewedBudget])),
      getDeletionImpact$: vi.fn().mockReturnValue(of(NO_LINKS_IMPACT)),
      deleteBudget$: vi
        .fn()
        .mockReturnValue(of({ success: true, message: 'Budget deleted' })),
    };
    const logger = { error: vi.fn(), warn: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        BudgetDetailsStore,
        TransactionImportApi,
        { provide: BudgetApi, useValue: budgetApi },
        {
          provide: SavingsGoalApi,
          useValue: {
            getAll$: vi.fn().mockReturnValue(of({ success: true, data: [] })),
          },
        },
        { provide: Logger, useValue: logger },
        {
          provide: UserSettingsStore,
          useValue: {
            currency: signal('CHF'),
            payDayOfMonth: signal(options.payDay),
          },
        },
        {
          provide: ApplicationConfiguration,
          useValue: {
            backendApiUrl: vi
              .fn()
              .mockReturnValue('http://localhost:3000/api/v1'),
          },
        },
        {
          provide: PostHogService,
          useValue: {
            captureException: vi.fn(),
            isInitialized: vi.fn(() => ({ value: true })),
            isEnabled: vi.fn(() => ({ value: true })),
            isFeatureEnabled: vi.fn(() => false),
          },
        },
      ],
    });

    const store = TestBed.inject(BudgetDetailsStore);
    store.setBudgetId(VIEWED_ID);
    TestBed.tick();
    await flush(() => store.budgetDetails() !== null);
    return {
      store,
      budgetApi,
      cache: TestBed.inject(MoneyCache),
      logger,
    };
  };

  const OCT_20_2026 = new Date(2026, 9, 20, 12);
  const OCT_26_2026 = new Date(2026, 9, 26, 12);

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('isViewedMonthFuture', () => {
    it.each([
      // payDay 1: the live month is the calendar month.
      { payDay: 1, today: OCT_20_2026, viewed: [10, 2026], expected: false },
      { payDay: 1, today: OCT_20_2026, viewed: [9, 2026], expected: false },
      { payDay: 1, today: OCT_20_2026, viewed: [11, 2026], expected: true },
      // payDay 25 before the 25th: still October.
      { payDay: 25, today: OCT_20_2026, viewed: [10, 2026], expected: false },
      { payDay: 25, today: OCT_20_2026, viewed: [11, 2026], expected: true },
      // payDay 25 on the 26th (quinzaine rule): November is live, December is not.
      { payDay: 25, today: OCT_26_2026, viewed: [10, 2026], expected: false },
      { payDay: 25, today: OCT_26_2026, viewed: [11, 2026], expected: false },
      { payDay: 25, today: OCT_26_2026, viewed: [12, 2026], expected: true },
    ])(
      'should be $expected for viewed $viewed with payDay $payDay',
      async ({ payDay, today, viewed: [month, year], expected }) => {
        const { store } = await setup({
          today,
          payDay,
          viewed: { month, year },
        });

        expect(store.isViewedMonthFuture()).toBe(expected);
      },
    );

    it('should be false while no month is loaded', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(OCT_20_2026);
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          BudgetDetailsStore,
          TransactionImportApi,
          {
            provide: BudgetApi,
            useValue: {
              getBudgetWithDetails$: vi.fn(),
              getAllBudgets$: vi.fn().mockReturnValue(of([])),
            },
          },
          {
            provide: SavingsGoalApi,
            useValue: {
              getAll$: vi.fn().mockReturnValue(of({ success: true, data: [] })),
            },
          },
          {
            provide: UserSettingsStore,
            useValue: { currency: signal('CHF'), payDayOfMonth: signal(1) },
          },
          {
            provide: ApplicationConfiguration,
            useValue: {
              backendApiUrl: vi
                .fn()
                .mockReturnValue('http://localhost:3000/api/v1'),
            },
          },
          {
            provide: PostHogService,
            useValue: {
              captureException: vi.fn(),
              isInitialized: vi.fn(() => ({ value: true })),
              isEnabled: vi.fn(() => ({ value: true })),
              isFeatureEnabled: vi.fn(() => false),
            },
          },
        ],
      });

      expect(TestBed.inject(BudgetDetailsStore).isViewedMonthFuture()).toBe(
        false,
      );
    });
  });

  describe('deletionImpact', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it('should return the impact of the viewed month', async () => {
      const { store, budgetApi } = await setup({
        today: OCT_20_2026,
        payDay: 1,
        viewed: { month: 11, year: 2026 },
      });

      await expect(store.deletionImpact(VIEWED_ID)).resolves.toEqual(
        NO_LINKS_IMPACT,
      );
      expect(budgetApi.getDeletionImpact$).toHaveBeenCalledWith(VIEWED_ID);
    });

    it('should return null and log when the impact cannot be read', async () => {
      const { store, budgetApi, logger } = await setup({
        today: OCT_20_2026,
        payDay: 1,
        viewed: { month: 11, year: 2026 },
      });
      budgetApi.getDeletionImpact$.mockReturnValue(
        throwError(() => new Error('network')),
      );

      await expect(store.deletionImpact(VIEWED_ID)).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('deleteMonth', () => {
    const listedIds = (cache: MoneyCache) =>
      cache.get<{ id: string }[]>(['budget', 'list'])?.data.map(({ id }) => id);
    const FUTURE = {
      today: OCT_20_2026,
      payDay: 1,
      viewed: { month: 11, year: 2026 },
    };

    it.each([true, false])(
      'should send confirmLinks=%s to the API',
      async (confirmLinks) => {
        const { store, budgetApi } = await setup(FUTURE);

        const isDeleted = await store.deleteMonth(
          VIEWED_ID,
          confirmLinks,
          vi.fn().mockResolvedValue(true),
        );

        expect(isDeleted).toBe(true);
        expect(budgetApi.deleteBudget$).toHaveBeenCalledWith(
          VIEWED_ID,
          confirmLinks,
        );
      },
    );

    it('should delete the month it is given, not the one now viewed', async () => {
      const { store, budgetApi, cache } = await setup(FUTURE);
      store.setBudgetId(OTHER_ID);

      await store.deleteMonth(
        VIEWED_ID,
        false,
        vi.fn().mockResolvedValue(true),
      );

      expect(budgetApi.deleteBudget$).toHaveBeenCalledWith(VIEWED_ID, false);
      expect(listedIds(cache)).toEqual([OTHER_ID]);
    });

    it('should leave the page before invalidating anything', async () => {
      const { store, cache } = await setup(FUTURE);
      const goals = ['savings-goals', 'list'];
      const wasFreshWhenLeaving = vi.fn();

      await store.deleteMonth(VIEWED_ID, false, async () => {
        wasFreshWhenLeaving(cache.get(goals)?.fresh);
      });

      expect(wasFreshWhenLeaving).toHaveBeenCalledExactlyOnceWith(true);
      expect(cache.get(goals)?.fresh).toBe(false);
    });

    it('should write the month out of the cached list before leaving', async () => {
      const { store, cache } = await setup(FUTURE);
      let idsWhenLeaving: unknown;

      await store.deleteMonth(VIEWED_ID, false, async () => {
        idsWhenLeaving = listedIds(cache);
      });

      expect(idsWhenLeaving).toEqual([OTHER_ID]);
    });

    it('should neither leave nor invalidate when the server refuses', async () => {
      const { store, budgetApi, cache, logger } = await setup(FUTURE);
      budgetApi.deleteBudget$.mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'links not confirmed',
              API_ERROR_CODES.BUDGET_DELETION_LINKS_UNCONFIRMED,
              409,
              undefined,
            ),
        ),
      );
      const leave = vi.fn().mockResolvedValue(true);

      const isDeleted = await store.deleteMonth(VIEWED_ID, false, leave);

      expect(isDeleted).toBe(false);
      expect(leave).not.toHaveBeenCalled();
      expect(cache.get(['savings-goals', 'list'])?.fresh).toBe(true);
      expect(listedIds(cache)).toEqual([OTHER_ID, VIEWED_ID]);
      // A 409 is an expected refusal, not a failure worth reporting.
      expect(logger.error).not.toHaveBeenCalled();
    });
  });
});
