import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  API_ERROR_CODES,
  type BudgetLineSavingsWithdrawalCreate,
} from 'pulpe-shared';

import { BudgetDetailsStore } from './budget-details-store';
import { TransactionImportApi } from '../transaction-import/transaction-import-api';
import { BudgetApi } from '@core/budget/budget-api';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { ApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { Logger } from '@core/logging/logger';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import {
  createMockBudgetDetailsResponse,
  createMockBudgetLine,
} from '../../../../testing/mock-factories';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { createMockDataCache } from '@core/testing';

const mockBudgetId = 'budget-savings-withdrawal-test';

// A far-future month in deficit (one expense, no income) so both the "current or
// future" gate and the "available < 0" gate hold regardless of the run date.
const mockBudgetDetailsResponse = createMockBudgetDetailsResponse({
  budget: { id: mockBudgetId, month: 6, year: 2099 },
  budgetLines: [
    createMockBudgetLine({
      id: 'expense-1',
      budgetId: mockBudgetId,
      name: 'Loyer',
      amount: 1000,
      kind: 'expense',
    }),
  ],
  transactions: [],
});

// Same month, built from an income and an expense whose float difference lands
// on `remaining`: every amount below is picked so the subtraction leaves IEEE
// noise, the very thing the chip used to leak into the amount input.
const detailsWithDeficitFrom = (income: number, expense: number) =>
  createMockBudgetDetailsResponse({
    budget: { id: mockBudgetId, month: 6, year: 2099 },
    budgetLines: [
      createMockBudgetLine({
        id: 'income-1',
        budgetId: mockBudgetId,
        name: 'Salaire',
        amount: income,
        kind: 'income',
      }),
      createMockBudgetLine({
        id: 'expense-1',
        budgetId: mockBudgetId,
        name: 'Loyer',
        amount: expense,
        kind: 'expense',
      }),
    ],
    transactions: [],
  });

const WITHDRAWAL_INPUT: BudgetLineSavingsWithdrawalCreate = {
  budgetId: mockBudgetId,
  amount: 320,
  incomeName: 'Mon épargne',
  savingName: 'Remettre sur ton épargne',
  groupId: '00000000-0000-4000-8000-0000000000aa',
};

const withdrawalResponse = {
  success: true as const,
  data: {
    groupId: WITHDRAWAL_INPUT.groupId,
    incomeLine: createMockBudgetLine({ id: 'income-1', kind: 'income' }),
    savingLine: createMockBudgetLine({ id: 'saving-1', kind: 'saving' }),
    createdBudget: null,
  },
};

const conflictError = new ApiError(
  'conflict',
  API_ERROR_CODES.SAVINGS_WITHDRAWAL_CONFLICT,
  409,
  undefined,
);

describe('BudgetDetailsStore — savings withdrawal (PUL-292)', () => {
  let store: BudgetDetailsStore;
  let createSavingsWithdrawal$: ReturnType<typeof vi.fn>;
  let deleteSavingsWithdrawal$: ReturnType<typeof vi.fn>;

  const waitFor = async (
    ready: () => boolean,
    timeout = 1000,
  ): Promise<void> => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (ready()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('store did not stabilize in time');
  };

  // Swaps the loaded budget, then waits for the store to leave the default
  // fixture's deficit of 1000 behind.
  const reloadWith = async (
    response: ReturnType<typeof detailsWithDeficitFrom>,
  ): Promise<void> => {
    vi.mocked(TestBed.inject(BudgetApi).getBudgetWithDetails$).mockReturnValue(
      of(response),
    );
    store.reloadBudgetDetails();
    await waitFor(() => store.savingsWithdrawalDeficit() !== 1000);
  };

  const makeCache = () => createMockDataCache();

  beforeEach(async () => {
    localStorage.clear();
    createSavingsWithdrawal$ = vi.fn().mockReturnValue(of(withdrawalResponse));
    deleteSavingsWithdrawal$ = vi.fn().mockReturnValue(of({ success: true }));

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        ...provideTranslocoForTest(),
        BudgetDetailsStore,
        TransactionImportApi,
        {
          provide: BudgetApi,
          useValue: {
            getBudgetWithDetails$: vi
              .fn()
              .mockReturnValue(of(mockBudgetDetailsResponse)),
            getAllBudgets$: vi.fn().mockReturnValue(of([])),
            createSavingsWithdrawal$,
            deleteSavingsWithdrawal$,
            cache: makeCache(),
          },
        },
        {
          provide: SavingsGoalApi,
          useValue: {
            getAll$: vi.fn().mockReturnValue(of({ success: true, data: [] })),
            cache: makeCache(),
          },
        },
        { provide: Logger, useValue: { error: vi.fn(), warn: vi.fn() } },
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

    store = TestBed.inject(BudgetDetailsStore);
    store.setBudgetId(mockBudgetId);
    TestBed.tick();
    await waitFor(() => store.budgetDetails() !== null);
  });

  describe('createSavingsWithdrawal', () => {
    it('creates the couple and returns the paired lines on success', async () => {
      const result = await store.createSavingsWithdrawal(WITHDRAWAL_INPUT);

      expect(createSavingsWithdrawal$).toHaveBeenCalledWith(WITHDRAWAL_INPUT);
      expect(result.data?.groupId).toBe(WITHDRAWAL_INPUT.groupId);
    });

    it('routes a typed ApiError through the localizer instead of a blanket message', async () => {
      createSavingsWithdrawal$.mockReturnValue(throwError(() => conflictError));
      const localizer = TestBed.inject(ApiErrorLocalizer);
      const localizeSpy = vi.spyOn(localizer, 'localizeApiError');

      const result = await store.createSavingsWithdrawal(WITHDRAWAL_INPUT);

      expect(result.data).toBeUndefined();
      expect(localizeSpy).toHaveBeenCalledWith(conflictError);
      expect(result.error).toBe(localizer.localizeApiError(conflictError));
      expect(store.error()).toBeUndefined();
    });
  });

  describe('deleteSavingsWithdrawal', () => {
    it('deletes with the chosen scope and returns null on success', async () => {
      const error = await store.deleteSavingsWithdrawal(
        WITHDRAWAL_INPUT.groupId!,
        'repayment',
      );

      expect(deleteSavingsWithdrawal$).toHaveBeenCalledWith(
        WITHDRAWAL_INPUT.groupId,
        'repayment',
      );
      expect(error).toBeNull();
    });

    it('returns the localized message and does NOT collapse the page on failure', async () => {
      deleteSavingsWithdrawal$.mockReturnValue(throwError(() => conflictError));
      const localizer = TestBed.inject(ApiErrorLocalizer);

      const error = await store.deleteSavingsWithdrawal(
        WITHDRAWAL_INPUT.groupId!,
        'pair',
      );

      expect(error).toBe(localizer.localizeApiError(conflictError));
      expect(store.error()).toBeUndefined();
    });
  });

  describe('savingsWithdrawalDeficit', () => {
    it('keeps a float-noisy deficit exact to the cent', async () => {
      // remaining = -196.96000000000004
      await reloadWith(detailsWithDeficitFrom(5000.04, 5197));

      expect(store.savingsWithdrawalDeficit()).toBe(196.96);
    });

    it('keeps a second decimal instead of rounding it away', async () => {
      // remaining = -197.39999999999964
      await reloadWith(detailsWithDeficitFrom(5000.04, 5197.44));

      expect(store.savingsWithdrawalDeficit()).toBe(197.4);
    });
  });

  describe('shouldShowSavingsWithdrawalAction', () => {
    it('shows the action on a current/future month in deficit', () => {
      expect(store.savingsWithdrawalDeficit()).toBe(1000);
      expect(store.shouldShowSavingsWithdrawalAction()).toBe(true);
    });

    it('shows the action again when a pioche exists and the month is back in deficit', async () => {
      const detailsWithExistingWithdrawal = createMockBudgetDetailsResponse({
        budget: { id: mockBudgetId, month: 6, year: 2099 },
        budgetLines: [
          createMockBudgetLine({
            id: 'expense-1',
            budgetId: mockBudgetId,
            name: 'Loyer',
            amount: 1000,
            kind: 'expense',
          }),
          createMockBudgetLine({
            id: 'withdrawal-income-1',
            budgetId: mockBudgetId,
            name: 'compte maison',
            amount: 500,
            kind: 'income',
            savingsWithdrawalGroupId: '00000000-0000-4000-8000-0000000000bb',
          }),
        ],
        transactions: [],
      });

      await reloadWith(detailsWithExistingWithdrawal);

      expect(store.savingsWithdrawalDeficit()).toBe(500);
      expect(store.shouldShowSavingsWithdrawalAction()).toBe(true);
    });

    it('shows the action for a real sub-unit deficit', async () => {
      await reloadWith(detailsWithDeficitFrom(1000, 1000.3));

      expect(store.savingsWithdrawalDeficit()).toBe(0.3);
      expect(store.shouldShowSavingsWithdrawalAction()).toBe(true);
    });

    it('shows the action for a one-cent deficit', async () => {
      await reloadWith(detailsWithDeficitFrom(1000, 1000.01));

      expect(store.savingsWithdrawalDeficit()).toBe(0.01);
      expect(store.shouldShowSavingsWithdrawalAction()).toBe(true);
    });

    it('hides the action when only binary float dust remains', async () => {
      await reloadWith(detailsWithDeficitFrom(1000, 1000 + 9e-13));

      expect(store.savingsWithdrawalDeficit()).toBe(0);
      expect(store.shouldShowSavingsWithdrawalAction()).toBe(false);
    });
  });
});
