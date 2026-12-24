import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  provideHttpClientTesting,
  HttpTestingController,
} from '@angular/common/http/testing';
import { of, throwError, Observable, Subject, ReplaySubject } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  API_ERROR_CODES,
  type BudgetLineCreate,
  type BudgetLineUpdate,
  type TransactionKind,
} from 'pulpe-shared';

import type { CheckOutcome } from '@core/budget';
import { BudgetDetailsStore } from './budget-details-store';
import { TransactionImportApi } from '../transaction-import/transaction-import-api';
import { BudgetApi } from '@core/budget/budget-api';
import { TransactionApi } from '@core/transaction/transaction-api';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { ApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { Logger } from '@core/logging/logger';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { PostHogService } from '@core/analytics/posthog';
import { FirstTransactionTracker } from '@core/transaction/first-transaction-tracker';
import {
  createMockBudget,
  createMockBudgetLine,
  createMockBudgetDetails,
  createMockTransaction,
} from '../../../../testing/mock-factories';
import { TranslocoService } from '@jsverse/transloco';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { MoneyCache } from '@core/cache/money-cache';

// Mock data
const mockBudgetId = 'budget-123';

const mockBudgetDetails = createMockBudgetDetails({
  budget: {
    id: mockBudgetId,
    userId: 'user-1',
    templateId: 'template-1',
    month: 1,
    year: 2024,
    description: 'January Budget',
  },
  budgetLines: [
    createMockBudgetLine({
      id: 'line-1',
      budgetId: mockBudgetId,
      templateLineId: 'tpl-1',
      name: 'Salary',
      amount: 5000,
      kind: 'income',
      recurrence: 'fixed',
    }),
    createMockBudgetLine({
      id: 'line-2',
      budgetId: mockBudgetId,
      templateLineId: 'tpl-2',
      name: 'Rent',
      amount: 1500,
      kind: 'expense',
      recurrence: 'fixed',
    }),
  ],
  transactions: [
    createMockTransaction({
      id: 'tx-1',
      budgetId: mockBudgetId,
      amount: 50,
      kind: 'expense',
      transactionDate: '2024-01-05',
      name: 'Groceries',
    }),
  ],
});

describe('BudgetDetailsStore - User Behavior Tests', () => {
  let service: BudgetDetailsStore;
  let httpMock: HttpTestingController;
  let mockBudgetApi: {
    getBudgetWithDetails$: ReturnType<typeof vi.fn>;
    getAllBudgets$: ReturnType<typeof vi.fn>;
    createBudgetLine$: ReturnType<typeof vi.fn>;
    updateBudgetLine$: ReturnType<typeof vi.fn>;
    deleteBudgetLine$: ReturnType<typeof vi.fn>;
    resetBudgetLineFromTemplate$: ReturnType<typeof vi.fn>;
    postponeBudgetLine$: ReturnType<typeof vi.fn>;
    toggleBudgetLineCheck$: ReturnType<typeof vi.fn>;
    checkBudgetLineTransactions$: ReturnType<typeof vi.fn>;
    createBudgetLineSpread$: ReturnType<typeof vi.fn>;
    spreadExistingBudgetLine$: ReturnType<typeof vi.fn>;
    spreadExistingTransaction$: ReturnType<typeof vi.fn>;
    createSavingsWithdrawal$: ReturnType<typeof vi.fn>;
    deleteSavingsWithdrawal$: ReturnType<typeof vi.fn>;
  };
  let mockTransactionApi: {
    create$: ReturnType<typeof vi.fn>;
    update$: ReturnType<typeof vi.fn>;
    remove$: ReturnType<typeof vi.fn>;
    toggleCheck$: ReturnType<typeof vi.fn>;
    postpone$: ReturnType<typeof vi.fn>;
  };
  let mockTransactionImportApi: { import$: ReturnType<typeof vi.fn> };
  let mockLogger: {
    debug: ReturnType<typeof vi.fn>;
    info: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };
  let mockApplicationConfiguration: {
    backendApiUrl: ReturnType<typeof vi.fn>;
  };
  let mockPostHogService: {
    captureException: ReturnType<typeof vi.fn>;
    isInitialized: ReturnType<typeof vi.fn>;
    isEnabled: ReturnType<typeof vi.fn>;
    isFeatureEnabled: ReturnType<typeof vi.fn>;
  };

  // Helper function to wait for resource to stabilize
  const waitForResourceStable = async (timeout = 1000): Promise<void> => {
    await vi.waitFor(
      () => {
        expect(service.isInitialLoading()).toBe(false);
      },
      { timeout },
    );
  };

  beforeEach(() => {
    // Create mocks
    mockBudgetApi = {
      getBudgetWithDetails$: vi.fn().mockReturnValue(of(mockBudgetDetails)),
      getAllBudgets$: vi.fn().mockReturnValue(of([])),
      createBudgetLine$: vi.fn(),
      updateBudgetLine$: vi.fn(),
      deleteBudgetLine$: vi.fn(),
      resetBudgetLineFromTemplate$: vi.fn(),
      postponeBudgetLine$: vi.fn(),
      toggleBudgetLineCheck$: vi.fn(),
      checkBudgetLineTransactions$: vi.fn(),
      createBudgetLineSpread$: vi.fn(),
      spreadExistingBudgetLine$: vi.fn(),
      spreadExistingTransaction$: vi.fn(),
      createSavingsWithdrawal$: vi.fn(),
      deleteSavingsWithdrawal$: vi.fn(),
    };

    mockTransactionApi = {
      create$: vi.fn(),
      update$: vi.fn(),
      remove$: vi.fn(),
      toggleCheck$: vi.fn(),
      postpone$: vi.fn(),
    };

    mockTransactionImportApi = { import$: vi.fn() };

    mockLogger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    mockApplicationConfiguration = {
      backendApiUrl: vi.fn().mockReturnValue('http://localhost:3000/api/v1'),
    };

    mockPostHogService = {
      captureException: vi.fn(),
      isInitialized: vi.fn(() => ({ value: true })),
      isEnabled: vi.fn(() => ({ value: true })),
      isFeatureEnabled: vi.fn(() => false),
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        ...provideTranslocoForTest(),
        BudgetDetailsStore,
        { provide: TransactionImportApi, useValue: mockTransactionImportApi },
        { provide: BudgetApi, useValue: mockBudgetApi },
        { provide: TransactionApi, useValue: mockTransactionApi },
        {
          provide: SavingsGoalApi,
          useValue: {
            getAll$: vi.fn().mockReturnValue(of({ success: true, data: [] })),
          },
        },
        { provide: Logger, useValue: mockLogger },
        {
          provide: ApplicationConfiguration,
          useValue: mockApplicationConfiguration,
        },
        { provide: PostHogService, useValue: mockPostHogService },
      ],
    });

    service = TestBed.inject(BudgetDetailsStore);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // Verify that no unexpected HTTP requests were made
    httpMock?.verify();
  });

  it('should instantiate budget details store', () => {
    expect(service).toBeTruthy();
  });

  describe('User views budget details', () => {
    it('displays budget with all income and expense lines when user opens budget page', async () => {
      // User opens a budget page
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      // Budget data is displayed
      const budgetDetails = service.budgetDetails();
      expect(budgetDetails).toBeDefined();
      expect(budgetDetails?.budgetLines).toHaveLength(2);

      // User sees their salary income
      const salaryLine = budgetDetails?.budgetLines.find(
        (l) => l.name === 'Salary',
      );
      expect(salaryLine?.amount).toBe(5000);
      expect(salaryLine?.kind).toBe('income');

      // User sees their rent expense
      const rentLine = budgetDetails?.budgetLines.find(
        (l) => l.name === 'Rent',
      );
      expect(rentLine?.amount).toBe(1500);
      expect(rentLine?.kind).toBe('expense');
    });

    it('stops fetching the budget the user just left when they switch mid-load', async () => {
      // Every budget answers with a request that never completes, so the first
      // one is still in flight when the user moves on.
      const isCancelled = new Map<string, boolean>();
      mockBudgetApi.getBudgetWithDetails$ = vi.fn(
        (budgetId: string) =>
          new Observable(() => {
            isCancelled.set(budgetId, false);
            return () => isCancelled.set(budgetId, true);
          }),
      );

      // User opens January, then navigates to February before it answers
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await vi.waitFor(() => expect(isCancelled.has(mockBudgetId)).toBe(true));

      service.setBudgetId('budget-next');
      TestBed.tick();
      await vi.waitFor(() => expect(isCancelled.has('budget-next')).toBe(true));

      // January's request was dropped instead of running to completion
      expect(isCancelled.get(mockBudgetId)).toBe(true);
    });
  });

  describe('User folds budget sections', () => {
    it('keeps the same folded set when a section reports the state it already has', () => {
      service.setSectionExpanded('Revenus', false);
      const folded = service.collapsedSections();

      service.setSectionExpanded('Revenus', false);
      service.setSectionExpanded('Dépenses', true);

      expect(service.collapsedSections()).toBe(folded);
      expect(folded.has('Revenus')).toBe(true);
    });
  });

  describe('User adds a budget line', () => {
    beforeEach(async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
    });

    it('new expense appears immediately in the budget list', async () => {
      // User adds a new grocery expense
      const newExpense: BudgetLineCreate = {
        budgetId: mockBudgetId,
        name: 'Courses',
        amount: 400,
        kind: 'expense',
        recurrence: 'fixed',
        isManuallyAdjusted: false,
      };

      mockBudgetApi.createBudgetLine$ = vi.fn().mockReturnValue(
        of({
          data: {
            id: 'line-new',
            ...newExpense,
            templateLineId: null,
            savingsGoalId: null,
            createdAt: '2024-01-15T10:00:00Z',
            updatedAt: '2024-01-15T10:00:00Z',
          },
        }),
      );

      const initialCount = service.budgetDetails()?.budgetLines.length || 0;

      // User clicks save
      const createPromise = service.createBudgetLine(newExpense);

      // The new line appears immediately in the list
      expect(service.budgetDetails()?.budgetLines.length).toBe(
        initialCount + 1,
      );

      // User can see the new expense with its details
      await createPromise;
      const addedLine = service
        .budgetDetails()
        ?.budgetLines.find((l) => l.name === 'Courses');
      expect(addedLine?.amount).toBe(400);
    });

    it('original budget is restored when server fails to save', async () => {
      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Network error')));

      // User tries to add an expense but server is down
      const error = await service.createBudgetLine({
        budgetId: mockBudgetId,
        name: 'Failed expense',
        amount: 100,
        kind: 'expense',
        recurrence: 'fixed',
        isManuallyAdjusted: false,
      });

      // The caller gets the message to toast, and the page stays loaded:
      // error() drives the full-page load-error card, which a refused line
      // must never trigger.
      expect(error).toBeTruthy();
      expect(service.error()).toBeUndefined();
    });

    it('surfaces the goal-horizon refusal instead of the generic add-failure copy', async () => {
      const horizonError = new ApiError(
        'unprocessable',
        API_ERROR_CODES.SAVINGS_GOAL_LINE_OUTSIDE_HORIZON,
        422,
        undefined,
      );
      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(throwError(() => horizonError));

      const error = await service.createBudgetLine({
        budgetId: mockBudgetId,
        name: 'Épargne hors horizon',
        amount: 100,
        kind: 'saving',
        recurrence: 'fixed',
        isManuallyAdjusted: false,
      });

      const localizer = TestBed.inject(ApiErrorLocalizer);
      expect(error).toBe(localizer.localizeApiError(horizonError));
      expect(service.error()).toBeUndefined();
    });

    // A 422 is a verdict the user already reads in a toast, so paging the
    // on-call for it is noise. A 503 never reached a verdict — that one is a
    // real fault and has to stay in the logs.
    it('logs a create that broke but stays quiet on one the server refused', async () => {
      const lineInput = {
        budgetId: mockBudgetId,
        name: 'Épargne hors horizon',
        amount: 100,
        kind: 'saving' as const,
        recurrence: 'fixed' as const,
        isManuallyAdjusted: false,
      };
      mockLogger.error.mockClear();

      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(
          throwError(
            () =>
              new ApiError(
                'unprocessable',
                API_ERROR_CODES.SAVINGS_GOAL_LINE_OUTSIDE_HORIZON,
                422,
                undefined,
              ),
          ),
        );
      await service.createBudgetLine(lineInput);

      expect(mockLogger.error).not.toHaveBeenCalled();

      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(
          throwError(() => new ApiError('boom', undefined, 503, undefined)),
        );
      await service.createBudgetLine(lineInput);

      expect(mockLogger.error).toHaveBeenCalledOnce();
    });

    // The spread submitter turns `retryable` into a "Réessayer" action. A 422 is
    // a verdict on this exact body, so replaying it can only earn the same 422.
    it('marks a refused spread final and a broken one worth replaying', async () => {
      const spreadInput = {
        budgetId: mockBudgetId,
        name: 'Épargne lissée',
        amount: 100,
        kind: 'saving' as const,
        mode: 'perMonth' as const,
        perMonthAmount: 100,
        months: [{ month: 6, year: 2026 }],
        spreadGroupId: 'group-1',
      };

      mockBudgetApi.createBudgetLineSpread$ = vi
        .fn()
        .mockReturnValue(
          throwError(
            () =>
              new ApiError(
                'unprocessable',
                API_ERROR_CODES.SAVINGS_GOAL_LINE_OUTSIDE_HORIZON,
                422,
                undefined,
              ),
          ),
        );
      const refused = await service.createBudgetLineSpread(spreadInput);

      mockBudgetApi.createBudgetLineSpread$ = vi
        .fn()
        .mockReturnValue(
          throwError(() => new ApiError('boom', undefined, 503, undefined)),
        );
      const broken = await service.createBudgetLineSpread(spreadInput);

      expect(refused.error).toBeTruthy();
      expect(refused.retryable).toBe(false);
      expect(broken.error).toBeTruthy();
      expect(broken.retryable).toBe(true);
    });

    // A request that never left the device carries `status: 0`. Nothing was
    // decided, so replaying it is exactly what the idempotency key is for —
    // offering "Fermer" instead of "Réessayer" strands the user offline.
    it('marks a spread that never reached the server worth replaying', async () => {
      const spreadInput = {
        budgetId: mockBudgetId,
        name: 'Épargne lissée',
        amount: 100,
        kind: 'saving' as const,
        mode: 'perMonth' as const,
        perMonthAmount: 100,
        months: [{ month: 6, year: 2026 }],
        spreadGroupId: 'group-offline',
      };

      mockBudgetApi.createBudgetLineSpread$ = vi
        .fn()
        .mockReturnValue(
          throwError(
            () =>
              new ApiError('Http failure response', undefined, 0, undefined),
          ),
        );
      const offline = await service.createBudgetLineSpread(spreadInput);

      expect(offline.error).toBeTruthy();
      expect(offline.retryable).toBe(true);
    });
  });

  describe('User edits a budget line', () => {
    beforeEach(async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
    });

    it('changes appear immediately when user updates an amount', async () => {
      mockBudgetApi.updateBudgetLine$ = vi.fn().mockReturnValue(
        of({
          data: {
            ...mockBudgetDetails.budgetLines[1],
            name: 'Updated Rent',
            amount: 1600,
            updatedAt: new Date().toISOString(),
          },
        }),
      );

      // User changes rent amount from 1500 to 1600
      await service.updateBudgetLine({
        id: 'line-2',
        name: 'Updated Rent',
        amount: 1600,
      });

      // The updated amount is visible immediately
      const rentLine = service
        .budgetDetails()
        ?.budgetLines.find((l) => l.id === 'line-2');
      expect(rentLine?.name).toBe('Updated Rent');
      expect(rentLine?.amount).toBe(1600);
    });

    it('original values are restored when update fails', async () => {
      mockBudgetApi.updateBudgetLine$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Server error')));

      // User tries to update but server fails
      const error = await service.updateBudgetLine({
        id: 'line-2',
        name: 'Failed Update',
        amount: 9999,
      });

      // Same contract as create: the message goes back to the caller's toast,
      // never onto the page-level error signal.
      expect(error).toBeTruthy();
      expect(service.error()).toBeUndefined();

      // Original values are preserved (via reload)
      // User doesn't see the failed update stuck in UI
    });
  });

  describe('User edits a prévision that has movements', () => {
    const loadForecastWithMovement = async (movementKind: TransactionKind) => {
      mockBudgetApi.getBudgetWithDetails$.mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId },
            budgetLines: [
              createMockBudgetLine({
                id: 'line-1',
                budgetId: mockBudgetId,
                amount: 400,
                kind: 'expense',
              }),
            ],
            transactions: [
              createMockTransaction({
                id: 'tx-1',
                budgetId: mockBudgetId,
                budgetLineId: 'line-1',
                amount: 500,
                kind: movementKind,
              }),
            ],
          }),
        ),
      );
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
    };

    it('moves its movements to the new kind before the server answers', async () => {
      await loadForecastWithMovement('expense');
      mockBudgetApi.updateBudgetLine$.mockReturnValue(new Subject());

      void service.updateBudgetLine({ id: 'line-1', kind: 'saving' });

      expect(service.financialTotals()).toMatchObject({
        expenses: 0,
        savings: 500,
        remaining: -500,
      });
    });

    // A movement older than the database rule can still differ from its forecast.
    it.each<TransactionKind>(['expense', 'saving'])(
      'restores a refused %s movement edit when the unchanged-kind forecast edit fails too',
      async (movementKind) => {
        await loadForecastWithMovement(movementKind);
        const movementRequest = new Subject();
        const forecastRequest = new Subject();
        mockTransactionApi.update$.mockReturnValue(movementRequest);
        mockBudgetApi.updateBudgetLine$.mockReturnValue(forecastRequest);

        const movementEdit = service.updateTransaction('tx-1', { amount: 900 });
        const forecastEdit = service.updateBudgetLine({
          id: 'line-1',
          kind: 'expense',
          amount: 450,
        });
        movementRequest.error(new Error('offline'));
        forecastRequest.error(new Error('offline'));
        await Promise.all([movementEdit, forecastEdit]);

        expect(service.budgetDetails()?.transactions[0]).toMatchObject({
          amount: 500,
          kind: movementKind,
        });
      },
    );
  });

  describe('User deletes a prévision that carries an account (CA46)', () => {
    const REVOLUT_ID = '00000000-0000-4000-8000-000000000b02';

    it('its real movements stay in the budget with the prévision account', async () => {
      mockBudgetApi.getBudgetWithDetails$.mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId },
            budgetLines: [
              createMockBudgetLine({
                id: 'courses',
                budgetId: mockBudgetId,
                name: 'Courses',
                amount: 400,
                kind: 'expense',
                accountId: REVOLUT_ID,
              }),
            ],
            transactions: [
              createMockTransaction({
                id: 'tx-courses',
                budgetId: mockBudgetId,
                budgetLineId: 'courses',
                amount: 120,
                kind: 'expense',
                accountId: null,
              }),
            ],
          }),
        ),
      );
      mockBudgetApi.deleteBudgetLine$ = vi.fn().mockReturnValue(of({}));
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      await service.deleteBudgetLine('courses');

      const [freed] = service.budgetDetails()!.transactions;
      expect(freed.budgetLineId).toBeNull();
      expect(freed.accountId).toBe(REVOLUT_ID);
    });
  });

  describe('User deletes a budget line', () => {
    beforeEach(async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
    });

    it('budget line disappears immediately from the list', async () => {
      mockBudgetApi.deleteBudgetLine$ = vi.fn().mockReturnValue(of({}));

      const initialCount = service.budgetDetails()?.budgetLines.length || 0;

      // User deletes the rent expense
      const error = await service.deleteBudgetLine('line-2');

      // The delete mutation resolves `undefined` on SUCCESS too (its response is
      // void), so a null message is the only thing that tells the two apart.
      expect(error).toBeNull();

      // The line is no longer visible
      const remainingLines = service.budgetDetails()?.budgetLines;
      expect(remainingLines?.length).toBe(initialCount - 1);
      expect(remainingLines?.find((l) => l.id === 'line-2')).toBeUndefined();
    });

    it('deleted line reappears when deletion fails on server', async () => {
      mockBudgetApi.deleteBudgetLine$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Cannot delete')));

      // User tries to delete but server refuses
      const error = await service.deleteBudgetLine('line-2');

      // The caller gets the message to toast, and the page stays loaded.
      expect(error).toBeTruthy();
      expect(service.error()).toBeUndefined();

      // The line remains in the list (data reloaded from server)
      // User sees that deletion didn't go through
    });
  });

  describe('User views budget calculations', () => {
    beforeEach(async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
    });

    it('budget totals update when user adds a new expense', async () => {
      // Initial budget has income of 5000 and expenses of 1500
      const initialLines = service.budgetDetails()?.budgetLines || [];
      const initialIncome = initialLines
        .filter((l) => l.kind === 'income')
        .reduce((sum, l) => sum + l.amount, 0);
      const initialExpenses = initialLines
        .filter((l) => l.kind === 'expense')
        .reduce((sum, l) => sum + l.amount, 0);

      expect(initialIncome).toBe(5000);
      expect(initialExpenses).toBe(1500);

      // User adds a new expense
      mockBudgetApi.createBudgetLine$ = vi.fn().mockReturnValue(
        of({
          data: {
            id: 'line-3',
            budgetId: mockBudgetId,
            name: 'Courses',
            amount: 400,
            kind: 'expense',
            recurrence: 'fixed',
            templateLineId: null,
            savingsGoalId: null,
            createdAt: '2024-01-15T10:00:00Z',
            updatedAt: '2024-01-15T10:00:00Z',
            isManuallyAdjusted: false,
          },
        }),
      );

      await service.createBudgetLine({
        budgetId: mockBudgetId,
        name: 'Courses',
        amount: 400,
        kind: 'expense',
        recurrence: 'fixed',
        isManuallyAdjusted: false,
      });

      // Budget now shows updated totals
      const updatedLines = service.budgetDetails()?.budgetLines || [];
      const newExpenses = updatedLines
        .filter((l) => l.kind === 'expense')
        .reduce((sum, l) => sum + l.amount, 0);

      expect(newExpenses).toBe(1900); // 1500 + 400
    });
  });

  describe('Complete user workflows', () => {
    beforeEach(async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
    });

    it('user can create, modify, and remove a budget line', async () => {
      // User starts with 2 budget lines
      const initialCount = service.budgetDetails()?.budgetLines.length || 0;
      expect(initialCount).toBe(2);

      // Step 1: User adds a transport expense
      const newBudgetLine: BudgetLineCreate = {
        budgetId: mockBudgetId,
        name: 'Transport',
        amount: 300,
        kind: 'expense',
        recurrence: 'fixed',
        isManuallyAdjusted: false,
      };

      const mockCreateResponse = {
        data: {
          id: 'line-transport',
          ...newBudgetLine,
          templateLineId: null,
          savingsGoalId: null,
          createdAt: '2024-01-15T10:00:00Z',
          updatedAt: '2024-01-15T10:00:00Z',
        },
      };

      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(of(mockCreateResponse));
      await service.createBudgetLine(newBudgetLine);

      // Transport expense appears in the list
      let currentData = service.budgetDetails();
      expect(currentData?.budgetLines.length).toBe(3);
      const transportLine = currentData?.budgetLines.find(
        (l) => l.id === 'line-transport',
      );
      expect(transportLine?.name).toBe('Transport');
      expect(transportLine?.amount).toBe(300);

      // Step 2: User realizes they need to adjust the amount
      const updateData: BudgetLineUpdate = {
        id: 'line-transport',
        name: 'Transport public',
        amount: 350,
      };

      const mockUpdateResponse = {
        data: {
          ...mockCreateResponse.data,
          ...updateData,
          updatedAt: '2024-01-15T11:00:00Z',
        },
      };

      mockBudgetApi.updateBudgetLine$ = vi
        .fn()
        .mockReturnValue(of(mockUpdateResponse));
      await service.updateBudgetLine(updateData);

      // The transport line shows the new amount
      currentData = service.budgetDetails();
      const updatedLine = currentData?.budgetLines.find(
        (l) => l.id === 'line-transport',
      );
      expect(updatedLine?.name).toBe('Transport public');
      expect(updatedLine?.amount).toBe(350);

      // Step 3: User decides to remove this expense
      mockBudgetApi.deleteBudgetLine$ = vi.fn().mockReturnValue(of({}));
      await service.deleteBudgetLine('line-transport');

      // The transport line is gone from the budget
      currentData = service.budgetDetails();
      expect(currentData?.budgetLines.length).toBe(2);
      expect(
        currentData?.budgetLines.find((l) => l.id === 'line-transport'),
      ).toBeUndefined();
    });

    it('user sees immediate feedback when adding budget line', async () => {
      // Control server response timing
      const createSubject = new Subject();
      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(createSubject.asObservable());

      const savingsLine: BudgetLineCreate = {
        budgetId: mockBudgetId,
        name: 'Épargne urgence',
        amount: 500,
        kind: 'saving',
        recurrence: 'fixed',
        isManuallyAdjusted: false,
        savingsGoalId: 'goal-1',
      };

      // User clicks save on a new savings goal
      service.createBudgetLine(savingsLine);

      // The savings appears immediately (with temporary ID)
      const budgetLines = service.budgetDetails()?.budgetLines || [];
      const tempLine = budgetLines.find((l) => l.name === 'Épargne urgence');
      expect(tempLine).toBeDefined();
      expect(tempLine?.amount).toBe(500);
      expect(tempLine?.savingsGoalId).toBe('goal-1');
    });

    it('temporary budget line is replaced when server confirms', async () => {
      // ReplaySubject(1) ensures emission is not lost if cachedMutation subscribes after emit
      const createSubject = new ReplaySubject(1);
      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(createSubject.asObservable());

      const savingsLine: BudgetLineCreate = {
        budgetId: mockBudgetId,
        name: 'Épargne urgence',
        amount: 500,
        kind: 'saving',
        recurrence: 'fixed',
        isManuallyAdjusted: false,
      };

      // User clicks save and gets immediate feedback
      const createPromise = service.createBudgetLine(savingsLine);

      // Server confirms the creation
      createSubject.next({
        data: {
          id: 'line-server-123',
          ...savingsLine,
          templateLineId: null,
          savingsGoalId: null,
          createdAt: '2024-01-15T10:00:00Z',
          updatedAt: '2024-01-15T10:00:00Z',
        },
      });
      createSubject.complete();
      await createPromise;

      // The temporary entry is replaced with the permanent one
      const budgetLines = service.budgetDetails()?.budgetLines || [];
      const permanentLine = budgetLines.find((l) => l.id === 'line-server-123');
      expect(permanentLine?.name).toBe('Épargne urgence');
    });

    it('no temporary entries remain after server confirmation', async () => {
      // ReplaySubject(1) ensures emission is not lost if cachedMutation subscribes after emit
      const createSubject = new ReplaySubject(1);
      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(createSubject.asObservable());

      const savingsLine: BudgetLineCreate = {
        budgetId: mockBudgetId,
        name: 'Épargne urgence',
        amount: 500,
        kind: 'saving',
        recurrence: 'fixed',
        isManuallyAdjusted: false,
      };

      // User creates budget line and server confirms — server echoes the client-generated id
      const createPromise = service.createBudgetLine(savingsLine);
      const budgetLinesAfterOptimistic =
        service.budgetDetails()?.budgetLines ?? [];
      const optimisticLine = budgetLinesAfterOptimistic.find(
        (l) => l.name === 'Épargne urgence',
      );
      expect(optimisticLine).toBeDefined();
      const clientId = optimisticLine!.id;

      createSubject.next({
        data: {
          id: clientId, // server echoes the client UUID it received
          ...savingsLine,
          templateLineId: null,
          savingsGoalId: null,
          createdAt: '2024-01-15T10:00:00Z',
          updatedAt: '2024-01-15T10:00:00Z',
        },
      });
      createSubject.complete();
      await createPromise;

      // Id stays stable from optimistic to server-confirmed (no temp/real swap)
      const budgetLines = service.budgetDetails()?.budgetLines || [];
      const persistedLine = budgetLines.find((l) => l.id === clientId);
      expect(persistedLine).toBeDefined();
      expect(persistedLine?.createdAt).toBe('2024-01-15T10:00:00Z');
    });

    it('user can delete transactions from their budget', async () => {
      // User has a transaction they want to remove
      const transactions = service.budgetDetails()?.transactions || [];
      expect(transactions.length).toBeGreaterThan(0);

      const transactionToDelete = transactions[0];
      mockTransactionApi.remove$ = vi.fn().mockReturnValue(of({}));

      // User deletes the transaction
      const error = await service.deleteTransaction(transactionToDelete.id);

      // Same void-response trap as deleteBudgetLine: a null motive is the only
      // thing that separates this success from a failure.
      expect(error).toBeNull();

      // The transaction is no longer in the list
      const remainingTransactions = service.budgetDetails()?.transactions || [];
      expect(
        remainingTransactions.find((t) => t.id === transactionToDelete.id),
      ).toBeUndefined();
    });
  });

  describe('User experiences with errors', () => {
    beforeEach(async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
    });

    it('surfaces the load-error card when the budget itself cannot be fetched', async () => {
      mockBudgetApi.getBudgetWithDetails$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Backend down')));

      service.setBudgetId('budget-unreachable');
      TestBed.tick();
      await vi.waitFor(() => {
        expect(service.error()).toBeTruthy();
      });
    });

    it('a mutation on a budget that never loaded leaves the cache untouched', async () => {
      // The budget is selected but unreachable: params resolve to a cache key
      // while the resource holds no value.
      mockBudgetApi.getBudgetWithDetails$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Backend down')));
      service.setBudgetId('budget-unreachable');
      TestBed.tick();
      await vi.waitFor(() => expect(service.error()).toBeTruthy());
      const writeToCache = vi.spyOn(TestBed.inject(MoneyCache), 'set');

      // User acts anyway
      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(of({ success: true, data: createMockBudgetLine() }));
      await service.createBudgetLine({
        budgetId: 'budget-unreachable',
        name: 'Courses',
        amount: 400,
        kind: 'expense',
        recurrence: 'one_off',
        isManuallyAdjusted: false,
      });

      // Nothing was written under the budget's key — not even a hole
      expect(service.budgetDetails()).toBeNull();
      expect(writeToCache).not.toHaveBeenCalled();
    });

    it('user sees error message when network fails', async () => {
      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Network error')));

      // User tries to add an expense but network is down
      const error = await service.createBudgetLine({
        budgetId: mockBudgetId,
        name: 'New expense',
        amount: 100,
        kind: 'expense',
        recurrence: 'fixed',
        isManuallyAdjusted: false,
      });

      // User sees that something went wrong, in a toast over a live budget
      expect(error).toBeTruthy();
      expect(service.error()).toBeUndefined();
    });

    it('user cannot add expenses with negative amounts', async () => {
      // Business rule: amounts must be positive
      const invalidExpense: BudgetLineCreate = {
        budgetId: mockBudgetId,
        name: 'Invalid expense',
        amount: -100, // Negative amount
        kind: 'expense',
        recurrence: 'fixed',
        isManuallyAdjusted: false,
      };

      // This should be validated before reaching the server
      // In a real app, validation would prevent this
      // For now, we test that errors are handled gracefully
      mockBudgetApi.createBudgetLine$ = vi
        .fn()
        .mockReturnValue(
          throwError(
            () => new Error('Validation error: Amount must be positive'),
          ),
        );

      const error = await service.createBudgetLine(invalidExpense);

      // User sees an error occurred
      expect(error).toBeTruthy();
      expect(service.error()).toBeUndefined();
    });
  });

  describe('User creates allocated transactions', () => {
    it.each(['lost response', 'recalculation failure'])(
      'recovers the committed adjustment after %s without another insert',
      async (failure) => {
        service.setBudgetId(mockBudgetId);
        TestBed.tick();
        await waitForResourceStable();
        const written = createMockTransaction({
          id: 'adjustment-id',
          budgetId: mockBudgetId,
          budgetLineId: null,
          name: 'Ajustement',
          amount: 25,
          kind: 'income',
          checkedAt: '2026-10-27T10:00:00Z',
        });
        mockTransactionApi.create$ = vi
          .fn()
          .mockReturnValue(throwError(() => new Error(failure)));
        mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
          of(
            createMockBudgetDetails({
              budget: { id: mockBudgetId },
              budgetLines: [],
              transactions: [written],
            }),
          ),
        );
        expect(
          await service.createAllocatedTransaction({
            id: written.id,
            budgetId: written.budgetId,
            name: written.name,
            amount: written.amount,
            kind: written.kind,
            checkedAt: written.checkedAt,
          }),
        ).toBeNull();
        expect(
          service
            .budgetDetails()
            ?.transactions.filter((tx) => tx.id === written.id),
        ).toEqual([written]);
        expect(mockTransactionApi.create$).toHaveBeenCalledTimes(1);
      },
    );

    it('recovers a committed movement of a separated account after a lost response', async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
      const written = createMockTransaction({
        id: 'separated-tx-id',
        budgetId: mockBudgetId,
        budgetLineId: 'separated-line',
        name: 'Carreleur',
        amount: 3000,
        kind: 'expense',
        checkedAt: null,
      });
      mockTransactionApi.create$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Lost response')));
      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId },
            budgetLines: [],
            transactions: [],
            separatedAccounts: [
              {
                accountId: 'acc-1',
                accountName: 'Chantier Dupont',
                budgetLines: [],
                transactions: [written],
              },
            ],
          }),
        ),
      );

      expect(
        await service.createAllocatedTransaction({
          id: written.id,
          budgetId: written.budgetId,
          budgetLineId: written.budgetLineId,
          name: written.name,
          amount: written.amount,
          kind: written.kind,
          checkedAt: null,
        }),
      ).toBeNull();
      expect(mockTransactionApi.create$).toHaveBeenCalledTimes(1);
    });

    it.each(['absent', 'read failed', 'different amount'])(
      'keeps a failed adjustment retryable when read-back is %s',
      async (outcome) => {
        service.setBudgetId(mockBudgetId);
        TestBed.tick();
        await waitForResourceStable();
        const payload = {
          id: 'adjustment-id',
          budgetId: mockBudgetId,
          name: 'Ajustement',
          amount: 25,
          kind: 'income' as const,
        };
        mockTransactionApi.create$ = vi
          .fn()
          .mockReturnValue(throwError(() => new Error('Lost response')));
        mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
          outcome === 'read failed'
            ? throwError(() => new Error('Offline'))
            : of(
                createMockBudgetDetails({
                  budget: { id: mockBudgetId },
                  transactions:
                    outcome === 'absent'
                      ? []
                      : [createMockTransaction({ ...payload, amount: 50 })],
                }),
              ),
        );
        expect(await service.createAllocatedTransaction(payload)).toBeTruthy();
        expect(mockTransactionApi.create$).toHaveBeenCalledTimes(1);
      },
    );

    it('keeps id stable from optimistic to server-confirmed (client UUID = server id)', async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      // Capture the id sent in the create payload — server is expected to echo it back
      let capturedClientId: string | undefined;
      mockTransactionApi.create$ = vi.fn((payload) => {
        capturedClientId = payload.id;
        return of({
          data: createMockTransaction({
            id: payload.id,
            budgetId: mockBudgetId,
            budgetLineId: 'line-2',
            name: 'DR-005 Tx',
            amount: 42,
            kind: 'expense',
            checkedAt: null,
          }),
        });
      });

      const recordCreated = vi.spyOn(
        TestBed.inject(FirstTransactionTracker),
        'recordCreated',
      );

      await service.createAllocatedTransaction({
        budgetId: mockBudgetId,
        budgetLineId: 'line-2',
        name: 'DR-005 Tx',
        amount: 42,
        kind: 'expense',
      });

      // PUL-306 — this page is one of the surfaces a first entry can come from.
      expect(recordCreated).toHaveBeenCalledWith('expense', 'budget_details');
      expect(capturedClientId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      const transactionIds =
        service.budgetDetails()?.transactions.map((tx) => tx.id) ?? [];
      expect(transactionIds).toContain(capturedClientId);
      expect(mockTransactionApi.create$).toHaveBeenCalledTimes(1);
    });

    it('should create transaction unchecked without affecting parent budget line state', async () => {
      const checkedTimestamp = '2024-01-15T10:00:00Z';

      // Parent budget line has checkedAt
      const checkedParentLine = createMockBudgetLine({
        id: 'line-checked',
        budgetId: mockBudgetId,
        name: 'Checked Parent',
        amount: 1000,
        kind: 'expense',
        recurrence: 'fixed',
        checkedAt: checkedTimestamp,
      });

      // Setup mock with checked parent BEFORE loading
      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId },
            budgetLines: [checkedParentLine],
            transactions: [],
          }),
        ),
      );

      // Load budget data
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      // Mock server response for transaction creation
      const serverTransaction = createMockTransaction({
        id: 'tx-server-1',
        budgetId: mockBudgetId,
        budgetLineId: 'line-checked',
        name: 'New Allocated Transaction',
        amount: 200,
        kind: 'expense',
        checkedAt: null,
      });

      mockTransactionApi.create$ = vi
        .fn()
        .mockReturnValue(of({ data: serverTransaction }));

      // User creates transaction linked to checked parent
      // (dialog-level schema would produce checkedAt: null; pass-through here)
      await service.createAllocatedTransaction({
        budgetId: mockBudgetId,
        budgetLineId: 'line-checked',
        name: 'New Allocated Transaction',
        amount: 200,
        kind: 'expense',
        checkedAt: null,
      });

      // Transaction should be created unchecked
      const transactions = service.budgetDetails()?.transactions ?? [];
      const createdTx = transactions.find(
        (tx) => tx.name === 'New Allocated Transaction',
      );

      expect(createdTx).toBeDefined();
      expect(createdTx?.checkedAt).toBeNull();

      // Verify API was called with checkedAt: null
      expect(mockTransactionApi.create$).toHaveBeenCalledWith(
        expect.objectContaining({
          checkedAt: null,
        }),
      );

      // Parent budget line should NOT have been unchecked (no child→parent sync)
      expect(mockBudgetApi.toggleBudgetLineCheck$).not.toHaveBeenCalled();

      const budgetLines = service.budgetDetails()?.budgetLines ?? [];
      const parentLine = budgetLines.find((l) => l.id === 'line-checked');
      expect(parentLine?.checkedAt).toBe(checkedTimestamp);
    });

    it('should not inherit checked state when parent budget line is unchecked', async () => {
      // Parent budget line without checkedAt
      const uncheckedParentLine = createMockBudgetLine({
        id: 'line-unchecked',
        budgetId: mockBudgetId,
        name: 'Unchecked Parent',
        amount: 1000,
        kind: 'expense',
        recurrence: 'fixed',
        checkedAt: null,
      });

      // Setup mock with unchecked parent BEFORE loading
      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId },
            budgetLines: [uncheckedParentLine],
            transactions: [],
          }),
        ),
      );

      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      const serverTransaction = createMockTransaction({
        id: 'tx-server-2',
        budgetId: mockBudgetId,
        budgetLineId: 'line-unchecked',
        name: 'Transaction to Unchecked',
        amount: 150,
        kind: 'expense',
        checkedAt: null,
      });

      mockTransactionApi.create$ = vi
        .fn()
        .mockReturnValue(of({ data: serverTransaction }));

      await service.createAllocatedTransaction({
        budgetId: mockBudgetId,
        budgetLineId: 'line-unchecked',
        name: 'Transaction to Unchecked',
        amount: 150,
        kind: 'expense',
      });

      const transactions = service.budgetDetails()?.transactions ?? [];
      const createdTx = transactions.find(
        (tx) => tx.name === 'Transaction to Unchecked',
      );

      expect(createdTx).toBeDefined();
      expect(createdTx?.checkedAt).toBeNull();
    });
  });

  describe('Cache invalidation', () => {
    it('delegates to BudgetApi which handles invalidation internally', async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      mockBudgetApi.updateBudgetLine$ = vi.fn().mockReturnValue(
        of({
          data: {
            ...mockBudgetDetails.budgetLines[1],
            name: 'Rent updated',
            amount: 1600,
          },
        }),
      );

      await service.updateBudgetLine({
        id: 'line-2',
        name: 'Rent updated',
        amount: 1600,
      });

      expect(mockBudgetApi.updateBudgetLine$).toHaveBeenCalledWith(
        'line-2',
        expect.objectContaining({ name: 'Rent updated', amount: 1600 }),
      );
    });

    it('delegates deleteBudgetLine to BudgetApi which handles invalidation internally', async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      mockBudgetApi.deleteBudgetLine$ = vi.fn().mockReturnValue(of({}));

      await service.deleteBudgetLine('line-2');

      expect(mockBudgetApi.deleteBudgetLine$).toHaveBeenCalledWith('line-2');
    });

    it('delegates deleteTransaction to BudgetApi which handles invalidation internally', async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      mockTransactionApi.remove$ = vi.fn().mockReturnValue(of({}));
      await service.deleteTransaction('tx-1');

      expect(mockTransactionApi.remove$).toHaveBeenCalledWith('tx-1');
    });
  });

  describe('User checks envelopes and allocated transactions', () => {
    it('checks envelope successfully without auto-checking allocated transactions', async () => {
      const targetLine = createMockBudgetLine({
        id: 'line-to-check',
        budgetId: mockBudgetId,
        name: 'Envelope to check',
        amount: 600,
        kind: 'expense',
        recurrence: 'fixed',
        checkedAt: null,
      });

      const allocatedUnchecked = createMockTransaction({
        id: 'tx-allocated-unchecked',
        budgetId: mockBudgetId,
        budgetLineId: 'line-to-check',
        name: 'Allocated unchecked',
        amount: 200,
        kind: 'expense',
        checkedAt: null,
      });

      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId },
            budgetLines: [targetLine],
            transactions: [allocatedUnchecked],
          }),
        ),
      );

      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      const checkedAtFromServer = '2024-01-20T12:00:00Z';
      mockBudgetApi.toggleBudgetLineCheck$ = vi.fn().mockReturnValue(
        of({
          data: {
            ...targetLine,
            checkedAt: checkedAtFromServer,
            updatedAt: checkedAtFromServer,
          },
        }),
      );

      const outcome = await service.toggleCheck('line-to-check');

      expect(outcome).toEqual({ status: 'applied' });
      const updatedLine = service
        .budgetDetails()
        ?.budgetLines.find((line) => line.id === 'line-to-check');
      const unchangedTransaction = service
        .budgetDetails()
        ?.transactions.find((tx) => tx.id === 'tx-allocated-unchecked');

      expect(updatedLine?.checkedAt).toBe(checkedAtFromServer);
      expect(unchangedTransaction?.checkedAt).toBeNull();
    });

    it('returns the message and leaves the page loaded when envelope toggle fails', async () => {
      const targetLine = createMockBudgetLine({
        id: 'line-toggle-fail',
        budgetId: mockBudgetId,
        name: 'Envelope toggle fail',
        amount: 500,
        kind: 'expense',
        recurrence: 'fixed',
        checkedAt: null,
      });

      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId },
            budgetLines: [targetLine],
            transactions: [],
          }),
        ),
      );

      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      mockBudgetApi.toggleBudgetLineCheck$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Toggle failed')));

      const outcome = await service.toggleCheck('line-toggle-fail');

      expect(outcome).toEqual({ status: 'failed', reason: expect.any(String) });
      expect(service.error()).toBeUndefined();
    });

    it('reports nothing and skips API call when envelope does not exist', async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      const outcome = await service.toggleCheck('line-does-not-exist');

      expect(outcome).toEqual({ status: 'skipped' });
      expect(mockBudgetApi.toggleBudgetLineCheck$).not.toHaveBeenCalled();
    });

    it('check-all preserves transaction amounts from optimistic state (BUG #1)', async () => {
      const parentLine = createMockBudgetLine({
        id: 'line-envelope',
        budgetId: mockBudgetId,
        name: 'Envelope',
        amount: 500,
        kind: 'expense',
        recurrence: 'fixed',
        checkedAt: null,
      });

      const txWithAmount = createMockTransaction({
        id: 'tx-with-amount',
        budgetId: mockBudgetId,
        budgetLineId: 'line-envelope',
        name: 'Groceries',
        amount: 42.5,
        kind: 'expense',
        checkedAt: null,
      });

      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId },
            budgetLines: [parentLine],
            transactions: [txWithAmount],
          }),
        ),
      );

      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      // API returns transaction with amount: 0 (encrypted column not decrypted)
      mockBudgetApi.checkBudgetLineTransactions$ = vi.fn().mockReturnValue(
        of({
          success: true,
          data: [
            {
              ...txWithAmount,
              amount: 0,
              checkedAt: '2024-01-20T12:00:00Z',
              updatedAt: '2024-01-20T12:00:00Z',
            },
          ],
        }),
      );

      await service.checkAllAllocatedTransactions('line-envelope');

      const tx = service
        .budgetDetails()
        ?.transactions?.find((t) => t.id === 'tx-with-amount');

      // Amount must be preserved from local state, not overwritten by API response
      expect(tx?.amount).toBe(42.5);
      // checkedAt must be updated from API response
      expect(tx?.checkedAt).toBe('2024-01-20T12:00:00Z');
    });

    it('check-all toggles only unchecked real allocated transactions (ignores unrelated lines)', async () => {
      const parentLine = createMockBudgetLine({
        id: 'line-parent',
        budgetId: mockBudgetId,
        name: 'Parent line',
        amount: 700,
        kind: 'expense',
        recurrence: 'fixed',
        checkedAt: null,
      });

      const txRealUnchecked = createMockTransaction({
        id: 'tx-real-unchecked',
        budgetId: mockBudgetId,
        budgetLineId: 'line-parent',
        name: 'Real unchecked',
        amount: 100,
        kind: 'expense',
        checkedAt: null,
      });
      const txRealChecked = createMockTransaction({
        id: 'tx-real-checked',
        budgetId: mockBudgetId,
        budgetLineId: 'line-parent',
        name: 'Real checked',
        amount: 120,
        kind: 'expense',
        checkedAt: '2024-01-19T09:00:00Z',
      });
      const txOtherLineUnchecked = createMockTransaction({
        id: 'tx-other-line',
        budgetId: mockBudgetId,
        budgetLineId: 'line-other',
        name: 'Other line unchecked',
        amount: 90,
        kind: 'expense',
        checkedAt: null,
      });

      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId },
            budgetLines: [parentLine],
            transactions: [
              txRealUnchecked,
              txRealChecked,
              txOtherLineUnchecked,
            ],
          }),
        ),
      );

      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      mockBudgetApi.checkBudgetLineTransactions$ = vi.fn().mockReturnValue(
        of({
          success: true,
          data: [
            {
              ...txRealUnchecked,
              checkedAt: '2024-01-20T11:00:00Z',
              updatedAt: '2024-01-20T11:00:00Z',
            },
          ],
        }),
      );

      await service.checkAllAllocatedTransactions('line-parent');

      expect(mockBudgetApi.checkBudgetLineTransactions$).toHaveBeenCalledTimes(
        1,
      );
      expect(mockBudgetApi.checkBudgetLineTransactions$).toHaveBeenCalledWith(
        'line-parent',
      );
      expect(mockTransactionApi.toggleCheck$).not.toHaveBeenCalled();

      const currentTransactions = service.budgetDetails()?.transactions ?? [];
      const realUncheckedAfter = currentTransactions.find(
        (tx) => tx.id === 'tx-real-unchecked',
      );
      const otherLineAfter = currentTransactions.find(
        (tx) => tx.id === 'tx-other-line',
      );

      expect(realUncheckedAfter?.checkedAt).toBe('2024-01-20T11:00:00Z');
      expect(otherLineAfter?.checkedAt).toBeNull();
    });
  });

  describe('User views financial summary', () => {
    it('should calculate realized balance based on checked items only', async () => {
      const checkedIncome = createMockBudgetLine({
        id: 'income-checked',
        budgetId: mockBudgetId,
        name: 'Checked Income',
        amount: 5000,
        kind: 'income',
        recurrence: 'fixed',
        checkedAt: '2024-01-15T10:00:00Z',
      });

      const uncheckedIncome = createMockBudgetLine({
        id: 'income-unchecked',
        budgetId: mockBudgetId,
        name: 'Unchecked Income',
        amount: 3000,
        kind: 'income',
        recurrence: 'fixed',
        checkedAt: null,
      });

      const checkedExpense = createMockBudgetLine({
        id: 'expense-checked',
        budgetId: mockBudgetId,
        name: 'Checked Expense',
        amount: 1500,
        kind: 'expense',
        recurrence: 'fixed',
        checkedAt: '2024-01-15T10:00:00Z',
      });

      const uncheckedExpense = createMockBudgetLine({
        id: 'expense-unchecked',
        budgetId: mockBudgetId,
        name: 'Unchecked Expense',
        amount: 500,
        kind: 'expense',
        recurrence: 'fixed',
        checkedAt: null,
      });

      const checkedTransaction = createMockTransaction({
        id: 'tx-checked',
        budgetId: mockBudgetId,
        name: 'Checked Transaction',
        amount: 200,
        kind: 'expense',
        checkedAt: '2024-01-15T10:00:00Z',
      });

      const uncheckedTransaction = createMockTransaction({
        id: 'tx-unchecked',
        budgetId: mockBudgetId,
        name: 'Unchecked Transaction',
        amount: 100,
        kind: 'expense',
        checkedAt: null,
      });

      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId, rollover: 500 },
            budgetLines: [
              checkedIncome,
              uncheckedIncome,
              checkedExpense,
              uncheckedExpense,
            ],
            transactions: [checkedTransaction, uncheckedTransaction],
          }),
        ),
      );

      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      // Checked income (5000) - checked expenses (1500) - checked transactions (200) + carry-over (500)
      expect(service.realizedBalance()).toBe(3800);
    });

    it('should count checked items accurately', async () => {
      const checkedLine1 = createMockBudgetLine({
        id: 'line-checked-1',
        budgetId: mockBudgetId,
        name: 'Checked Line 1',
        amount: 1000,
        kind: 'expense',
        recurrence: 'fixed',
        checkedAt: '2024-01-15T10:00:00Z',
      });

      const checkedLine2 = createMockBudgetLine({
        id: 'line-checked-2',
        budgetId: mockBudgetId,
        name: 'Checked Line 2',
        amount: 2000,
        kind: 'income',
        recurrence: 'fixed',
        checkedAt: '2024-01-15T10:00:00Z',
      });

      const uncheckedLine = createMockBudgetLine({
        id: 'line-unchecked',
        budgetId: mockBudgetId,
        name: 'Unchecked Line',
        amount: 500,
        kind: 'expense',
        recurrence: 'fixed',
        checkedAt: null,
      });

      const checkedTx = createMockTransaction({
        id: 'tx-checked',
        budgetId: mockBudgetId,
        name: 'Checked Transaction',
        amount: 100,
        kind: 'expense',
        checkedAt: '2024-01-15T10:00:00Z',
      });

      const uncheckedTx = createMockTransaction({
        id: 'tx-unchecked',
        budgetId: mockBudgetId,
        name: 'Unchecked Transaction',
        amount: 50,
        kind: 'expense',
        checkedAt: null,
      });

      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: mockBudgetId },
            budgetLines: [checkedLine1, checkedLine2, uncheckedLine],
            transactions: [checkedTx, uncheckedTx],
          }),
        ),
      );

      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      // 2 checked budget lines + 1 checked transaction = 3
      expect(service.checkedItemsCount()).toBe(3);

      // Total items: 3 budget lines + 2 transactions = 5
      expect(service.totalItemsCount()).toBe(5);
    });
  });

  describe('Adjacent budget prefetch after financial mutations', () => {
    const nextBudgetId = 'budget-next';

    beforeEach(async () => {
      mockBudgetApi.getAllBudgets$ = vi.fn().mockReturnValue(
        of([
          { id: mockBudgetId, month: 1, year: 2024 },
          { id: nextBudgetId, month: 2, year: 2024 },
        ]),
      );

      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      mockBudgetApi.getBudgetWithDetails$.mockClear();
    });

    it('re-prefetches next budget after transaction update to refresh rollover', async () => {
      const updatedTx = createMockTransaction({
        id: 'tx-1',
        budgetId: mockBudgetId,
        amount: 999,
        kind: 'expense',
      });
      mockTransactionApi.update$ = vi
        .fn()
        .mockReturnValue(of({ data: updatedTx }));

      await service.updateTransaction('tx-1', { amount: 999 });

      expect(mockBudgetApi.getBudgetWithDetails$).toHaveBeenCalledWith(
        nextBudgetId,
      );
    });

    it('re-prefetches next budget after budget line deletion', async () => {
      mockBudgetApi.deleteBudgetLine$ = vi
        .fn()
        .mockReturnValue(of({ data: null }));

      await service.deleteBudgetLine('line-2');
      await waitForResourceStable();

      expect(mockBudgetApi.getBudgetWithDetails$).toHaveBeenCalledWith(
        nextBudgetId,
      );
      // Asked after the refresh, so opening that month does not ask again.
      expect(
        TestBed.inject(MoneyCache).get(['budget', 'details', nextBudgetId])
          ?.fresh,
      ).toBe(true);
    });

    it('keeps the next budget after a check, which moves no carry-over', async () => {
      mockBudgetApi.toggleBudgetLineCheck$ = vi.fn().mockReturnValue(
        of({
          data: createMockBudgetLine({
            id: 'line-1',
            budgetId: mockBudgetId,
            checkedAt: new Date().toISOString(),
          }),
        }),
      );

      await service.toggleCheck('line-1');

      expect(mockBudgetApi.getBudgetWithDetails$).not.toHaveBeenCalledWith(
        nextBudgetId,
      );
    });

    it('ages every month after a write, so the carry-over is read again on navigation', async () => {
      const cache = TestBed.inject(MoneyCache);
      const anotherMonth = ['budget', 'details', 'budget-december'];
      cache.set(anotherMonth, mockBudgetDetails);

      mockBudgetApi.createBudgetLine$ = vi.fn().mockReturnValue(
        of({
          data: createMockBudgetLine({
            id: 'line-new',
            budgetId: mockBudgetId,
            name: 'Test expense',
            amount: 10,
            kind: 'expense',
            recurrence: 'one_off',
          }),
        }),
      );

      await service.createBudgetLine({
        budgetId: mockBudgetId,
        name: 'Test expense',
        amount: 10,
        kind: 'expense',
        recurrence: 'one_off',
        isManuallyAdjusted: false,
      });

      expect(cache.get(anotherMonth)?.fresh).toBe(false);
      expect(mockBudgetApi.getBudgetWithDetails$).toHaveBeenCalledWith(
        nextBudgetId,
      );
    });
  });

  describe('User postpones items to next month (PUL-22)', () => {
    beforeEach(async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
    });

    it('budget line disappears immediately when postponed', async () => {
      mockBudgetApi.postponeBudgetLine$ = vi.fn().mockReturnValue(
        of({
          success: true,
          data: {
            ...mockBudgetDetails.budgetLines[1],
            sourceBudgetId: mockBudgetId,
            targetBudgetId: 'budget-next',
          },
        }),
      );

      const initialCount = service.budgetDetails()?.budgetLines.length ?? 0;

      const error = await service.postponeBudgetLine('line-2');

      expect(error).toBeNull();
      const remaining = service.budgetDetails()?.budgetLines;
      expect(remaining?.length).toBe(initialCount - 1);
      expect(remaining?.find((l) => l.id === 'line-2')).toBeUndefined();
      expect(mockBudgetApi.postponeBudgetLine$).toHaveBeenCalledWith('line-2');
    });

    it('postponed budget line reappears and surfaces an error when server rejects', async () => {
      mockBudgetApi.postponeBudgetLine$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Cannot postpone')));

      const error = await service.postponeBudgetLine('line-2');

      expect(error).toBeTruthy();
      expect(service.error()).toBeUndefined();
      expect(
        service.budgetDetails()?.budgetLines.find((l) => l.id === 'line-2'),
      ).toBeDefined();
    });

    it('free transaction disappears immediately when postponed', async () => {
      mockTransactionApi.postpone$ = vi.fn().mockReturnValue(
        of({
          success: true,
          data: {
            ...mockBudgetDetails.transactions[0],
            sourceBudgetId: mockBudgetId,
            targetBudgetId: 'budget-next',
          },
        }),
      );

      const initialCount = service.budgetDetails()?.transactions.length ?? 0;

      const error = await service.postponeTransaction('tx-1');

      expect(error).toBeNull();
      const remaining = service.budgetDetails()?.transactions;
      expect(remaining?.length).toBe(initialCount - 1);
      expect(remaining?.find((t) => t.id === 'tx-1')).toBeUndefined();
      expect(mockTransactionApi.postpone$).toHaveBeenCalledWith('tx-1');
    });
  });

  describe('hasNextMonthBudget — calendar adjacency (PUL-22 CA5)', () => {
    // Current budget is month 1 / year 2024 (mockBudgetDetails).
    const currentMonthBudget = createMockBudget({
      id: mockBudgetId,
      month: 1,
      year: 2024,
    });

    it('is true when the next calendar month budget exists in the list', async () => {
      mockBudgetApi.getAllBudgets$ = vi
        .fn()
        .mockReturnValue(
          of([
            currentMonthBudget,
            createMockBudget({ id: 'budget-feb', month: 2, year: 2024 }),
          ]),
        );
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      expect(service.hasNextMonthBudget()).toBe(true);
    });

    it('is false when the next calendar month budget is missing', async () => {
      mockBudgetApi.getAllBudgets$ = vi
        .fn()
        .mockReturnValue(
          of([
            currentMonthBudget,
            createMockBudget({ id: 'budget-mar', month: 3, year: 2024 }),
          ]),
        );
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      expect(service.hasNextMonthBudget()).toBe(false);
    });

    it('rolls over December to January of the next year', async () => {
      const decemberBudgetId = 'budget-dec';
      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: decemberBudgetId, month: 12, year: 2024 },
            budgetLines: [],
            transactions: [],
          }),
        ),
      );
      mockBudgetApi.getAllBudgets$ = vi
        .fn()
        .mockReturnValue(
          of([
            createMockBudget({ id: decemberBudgetId, month: 12, year: 2024 }),
            createMockBudget({ id: 'budget-jan', month: 1, year: 2025 }),
          ]),
        );
      service.setBudgetId(decemberBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      expect(service.hasNextMonthBudget()).toBe(true);
    });

    it('does not match same-month January of the current year across the December boundary', async () => {
      const decemberBudgetId = 'budget-dec';
      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: { id: decemberBudgetId, month: 12, year: 2024 },
            budgetLines: [],
            transactions: [],
          }),
        ),
      );
      mockBudgetApi.getAllBudgets$ = vi.fn().mockReturnValue(
        of([
          createMockBudget({ id: decemberBudgetId, month: 12, year: 2024 }),
          createMockBudget({
            id: 'budget-jan-same-year',
            month: 1,
            year: 2024,
          }),
        ]),
      );
      service.setBudgetId(decemberBudgetId);
      TestBed.tick();
      await waitForResourceStable();

      expect(service.hasNextMonthBudget()).toBe(false);
    });
  });

  // The page renders error() as a card that REPLACES the budget, so a refused
  // mutation must never write there. Most mutations went uncovered, which is how
  // the defect survived its first fix — this guard drives every one of them, and
  // the enumeration test at the end fails when a new one is added without a case.
  describe('No mutation reports its refusal on the page error signal', () => {
    const PERIODS = [
      { year: 2024, month: 2, amount: 750 },
      { year: 2024, month: 3, amount: 750 },
    ];

    // The 3 check mutations answer with a 3-way outcome; only `failed` carries a motive.
    const checkOutcomeReason = (outcome: CheckOutcome): string | null =>
      outcome.status === 'failed' ? outcome.reason : null;

    const mutations: {
      name: string;
      api:
        | keyof typeof mockBudgetApi
        | `transaction.${keyof typeof mockTransactionApi}`;
      run: () => Promise<string | null>;
    }[] = [
      {
        name: 'createBudgetLine',
        api: 'createBudgetLine$',
        run: () =>
          service.createBudgetLine({
            budgetId: mockBudgetId,
            name: 'Courses',
            amount: 100,
            kind: 'expense',
            recurrence: 'one_off',
            isManuallyAdjusted: false,
          }),
      },
      {
        name: 'updateBudgetLine',
        api: 'updateBudgetLine$',
        run: () => service.updateBudgetLine({ id: 'line-2', amount: 1600 }),
      },
      {
        name: 'deleteBudgetLine',
        api: 'deleteBudgetLine$',
        run: () => service.deleteBudgetLine('line-2'),
      },
      {
        name: 'resetBudgetLineFromTemplate',
        api: 'resetBudgetLineFromTemplate$',
        run: () => service.resetBudgetLineFromTemplate('line-2'),
      },
      {
        name: 'postponeBudgetLine',
        api: 'postponeBudgetLine$',
        run: () => service.postponeBudgetLine('line-2'),
      },
      {
        name: 'toggleCheck',
        api: 'toggleBudgetLineCheck$',
        run: async () =>
          checkOutcomeReason(await service.toggleCheck('line-2')),
      },
      {
        name: 'checkAllAllocatedTransactions',
        api: 'checkBudgetLineTransactions$',
        run: async () =>
          checkOutcomeReason(
            await service.checkAllAllocatedTransactions('line-2'),
          ),
      },
      {
        name: 'createAllocatedTransaction',
        api: 'transaction.create$',
        run: () =>
          service.createAllocatedTransaction({
            budgetId: mockBudgetId,
            budgetLineId: 'line-2',
            name: 'Courses',
            amount: 30,
            kind: 'expense',
            transactionDate: '2024-01-10',
          }),
      },
      {
        name: 'updateTransaction',
        api: 'transaction.update$',
        run: () => service.updateTransaction('tx-1', { amount: 60 }),
      },
      {
        name: 'deleteTransaction',
        api: 'transaction.remove$',
        run: () => service.deleteTransaction('tx-1'),
      },
      {
        name: 'toggleTransactionCheck',
        api: 'transaction.toggleCheck$',
        run: async () =>
          checkOutcomeReason(await service.toggleTransactionCheck('tx-1')),
      },
      {
        name: 'postponeTransaction',
        api: 'transaction.postpone$',
        run: () => service.postponeTransaction('tx-1'),
      },
      // The four below answer with a payload wrapper; `.error` is the same motive.
      {
        name: 'createBudgetLineSpread',
        api: 'createBudgetLineSpread$',
        run: async () =>
          (
            await service.createBudgetLineSpread({
              name: 'Prime',
              kind: 'expense',
              mode: 'perMonth',
              perMonthAmount: 100,
              months: [{ year: 2024, month: 2 }],
              spreadGroupId: '11111111-1111-4111-8111-111111111111',
            })
          ).error ?? null,
      },
      {
        name: 'spreadExistingBudgetLine',
        api: 'spreadExistingBudgetLine$',
        run: async () =>
          (await service.spreadExistingBudgetLine('line-2', PERIODS)).error ??
          null,
      },
      {
        name: 'spreadExistingTransaction',
        api: 'spreadExistingTransaction$',
        run: async () =>
          (await service.spreadExistingTransaction('tx-1', PERIODS)).error ??
          null,
      },
      {
        name: 'createSavingsWithdrawal',
        api: 'createSavingsWithdrawal$',
        run: async () =>
          (
            await service.createSavingsWithdrawal({
              budgetId: mockBudgetId,
              groupId: '22222222-2222-4222-8222-222222222222',
              amount: 200,
              incomeName: 'Pioche épargne',
              savingName: 'Retrait épargne',
            })
          ).error ?? null,
      },
      {
        name: 'deleteSavingsWithdrawal',
        api: 'deleteSavingsWithdrawal$',
        run: () =>
          service.deleteSavingsWithdrawal(
            '22222222-2222-4222-8222-222222222222',
            'pair',
          ),
      },
    ];

    beforeEach(async () => {
      // The transaction is allocated and unchecked so that no mutation guard
      // short-circuits before its API call.
      mockBudgetApi.getBudgetWithDetails$ = vi.fn().mockReturnValue(
        of(
          createMockBudgetDetails({
            budget: {
              id: mockBudgetId,
              month: 1,
              year: 2024,
              templateId: 'template-1',
            },
            budgetLines: [
              createMockBudgetLine({
                id: 'line-2',
                budgetId: mockBudgetId,
                templateLineId: 'tpl-2',
                amount: 1500,
                kind: 'expense',
              }),
            ],
            transactions: [
              createMockTransaction({
                id: 'tx-1',
                budgetId: mockBudgetId,
                budgetLineId: 'line-2',
                amount: 50,
                kind: 'expense',
                checkedAt: null,
              }),
            ],
          }),
        ),
      );
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
    });

    function failCall(api: (typeof mutations)[number]['api'], error: unknown) {
      const fail = vi.fn().mockReturnValue(throwError(() => error));
      if (api.startsWith('transaction.')) {
        const name = api.slice('transaction.'.length);
        mockTransactionApi[name as keyof typeof mockTransactionApi] = fail;
      } else {
        mockBudgetApi[api as keyof typeof mockBudgetApi] = fail;
      }
    }

    it.each(mutations)(
      '$name hands its motive back and leaves the budget on screen',
      async ({ api, run }) => {
        failCall(api, new Error('Server down'));

        const error = await run();

        expect(error).toBeTruthy();
        expect(service.error()).toBeUndefined();
      },
    );

    // PUL-329 — editing or deleting a withdrawal-funded income runs through the
    // goal's balance policy, so the server answers with a code that names the
    // real cause: the pot is short, the goal moved, the kind cannot change. A
    // blanket "la mise à jour a échoué" tells the user none of it. (Creating one
    // is not here: budget-details only creates ALLOCATED transactions, and a
    // withdrawal can never be allocated.)
    it.each(
      mutations.filter(({ name }) =>
        ['updateTransaction', 'deleteTransaction'].includes(name),
      ),
    )(
      '$name surfaces the code the server refused with',
      async ({ api, run }) => {
        const refusal = new ApiError(
          'refused',
          API_ERROR_CODES.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE,
          422,
          undefined,
        );
        failCall(api, refusal);
        const localizer = TestBed.inject(ApiErrorLocalizer);

        const error = await run();

        expect(error).toBe(localizer.localizeApiError(refusal));
      },
    );

    it('covers every mutation the store exposes', () => {
      const asyncMethods = Object.getOwnPropertyNames(
        BudgetDetailsStore.prototype,
      ).filter(
        (name) =>
          Object.getOwnPropertyDescriptor(BudgetDetailsStore.prototype, name)
            ?.value?.constructor?.name === 'AsyncFunction',
      );

      // `importTransactions` answers with a richer outcome (it keeps the refusal
      // code) and is covered by its own block below. `deletionImpact` and
      // `deleteMonth` (PUL-361) answer a payload and a boolean, not a motive, and
      // are covered in budget-details-store.spec.ts.
      expect(asyncMethods.sort()).toEqual(
        [
          ...mutations.map((mutation) => mutation.name),
          'importTransactions',
          'deletionImpact',
          'deleteMonth',
        ].sort(),
      );
    });
  });

  // PUL-25 — the import creates N Réels server-side, all or nothing.
  describe('importTransactions', () => {
    let cache: MoneyCache;
    const statement = new File(['<Document/>'], 'releve.xml', {
      type: 'text/xml',
    });

    beforeEach(async () => {
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
      cache = TestBed.inject(MoneyCache);
    });

    it('returns the result and reads the month again on success', async () => {
      const result = { createdCount: 3, attachedCount: 1, skippedCount: 1 };
      const decisions = [
        { position: 2, budgetLineId: '00000000-0000-4000-8000-0000000000a1' },
      ];
      mockTransactionImportApi.import$.mockReturnValue(
        of({ success: true, data: result }),
      );

      const outcome = await service.importTransactions(
        mockBudgetId,
        statement,
        decisions,
      );

      expect(mockTransactionImportApi.import$).toHaveBeenCalledWith(
        mockBudgetId,
        statement,
        decisions,
      );
      expect(outcome).toEqual({ status: 'imported', result });
      await vi.waitFor(() =>
        expect(mockBudgetApi.getBudgetWithDetails$).toHaveBeenCalledTimes(2),
      );
    });

    it('hands back the refusal code and leaves the budget on screen', async () => {
      const refusal = new ApiError(
        'conflict',
        API_ERROR_CODES.TRANSACTION_IMPORT_CONFLICT,
        409,
        undefined,
      );
      mockTransactionImportApi.import$.mockReturnValue(
        throwError(() => refusal),
      );
      const localizer = TestBed.inject(ApiErrorLocalizer);

      const outcome = await service.importTransactions(mockBudgetId, statement);

      expect(outcome).toEqual({
        status: 'failed',
        message: localizer.localizeApiError(refusal),
        code: API_ERROR_CODES.TRANSACTION_IMPORT_CONFLICT,
      });
      expect(service.error()).toBeUndefined();
      expect(cache.get(['budget', 'details', mockBudgetId])?.fresh).toBe(true);
    });

    it('reports an unexpected server failure', async () => {
      mockTransactionImportApi.import$.mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'boom',
              API_ERROR_CODES.TRANSACTION_IMPORT_FAILED,
              500,
              undefined,
            ),
        ),
      );
      mockLogger.error.mockClear();

      const outcome = await service.importTransactions(mockBudgetId, statement);

      expect(outcome.status).toBe('failed');
      expect(mockLogger.error).toHaveBeenCalledOnce();
    });

    it('still refreshes the month when only the balance recalculation failed', async () => {
      const lag = new ApiError(
        'recalculation failed',
        API_ERROR_CODES.TRANSACTION_IMPORT_RECALCULATION_FAILED,
        500,
        undefined,
      );
      mockTransactionImportApi.import$.mockReturnValue(throwError(() => lag));
      mockLogger.error.mockClear();

      const outcome = await service.importTransactions(mockBudgetId, statement);

      expect(outcome.status).toBe('importedWithWarning');
      // A partial success: the Réels exist, so no "import failed" report.
      expect(mockLogger.error).not.toHaveBeenCalled();
      await vi.waitFor(() =>
        expect(mockBudgetApi.getBudgetWithDetails$).toHaveBeenCalledTimes(2),
      );
    });
  });

  // Two different rows can be written at once: each call gets its own outcome
  // and undoes its own edit only.
  describe('concurrent mutations', () => {
    const lineA = createMockBudgetLine({
      id: 'line-a',
      budgetId: mockBudgetId,
      name: 'Loyer',
      amount: 1500,
      kind: 'expense',
      recurrence: 'fixed',
      checkedAt: null,
    });
    const lineB = createMockBudgetLine({
      id: 'line-b',
      budgetId: mockBudgetId,
      name: 'Assurance',
      amount: 300,
      kind: 'expense',
      recurrence: 'fixed',
      checkedAt: null,
    });
    const checkedAtOf = (id: string) =>
      service.budgetDetails()?.budgetLines.find((line) => line.id === id)
        ?.checkedAt;

    beforeEach(async () => {
      mockBudgetApi.getBudgetWithDetails$ = vi.fn((id: string) =>
        of(
          createMockBudgetDetails({
            budget: { id },
            budgetLines: id === mockBudgetId ? [lineA, lineB] : [],
            transactions: [],
          }),
        ),
      );
      service.setBudgetId(mockBudgetId);
      TestBed.tick();
      await waitForResourceStable();
    });

    it('keeps a pending check on screen when a refresh lands before its answer', async () => {
      const answer$ = new Subject<{ data: typeof lineA }>();
      mockBudgetApi.toggleBudgetLineCheck$ = vi.fn().mockReturnValue(answer$);

      const check = service.toggleCheck('line-a');
      expect(checkedAtOf('line-a')).toBeTruthy();

      service.reloadBudgetDetails();
      TestBed.tick();
      await vi.waitFor(() =>
        expect(mockBudgetApi.getBudgetWithDetails$).toHaveBeenCalledTimes(2),
      );
      await vi.waitFor(() => expect(service.isStale()).toBe(false));
      expect(checkedAtOf('line-a')).toBeTruthy();

      answer$.error(new Error('Server down'));
      await check;
      expect(checkedAtOf('line-a')).toBeNull();
    });

    it('writes an accepted check into its own month when the user has moved on', async () => {
      const answer$ = new Subject<{ data: typeof lineA }>();
      mockBudgetApi.toggleBudgetLineCheck$ = vi.fn().mockReturnValue(answer$);

      const check = service.toggleCheck('line-a');
      service.setBudgetId('another-month');
      TestBed.tick();
      await vi.waitFor(() =>
        expect(service.budgetDetails()?.id).toBe('another-month'),
      );
      expect(service.budgetDetails()?.budgetLines).toEqual([]);

      answer$.next({ data: { ...lineA, checkedAt: '2024-01-20T12:00:00Z' } });
      expect(await check).toEqual({ status: 'applied' });

      expect(service.budgetDetails()?.budgetLines).toEqual([]);
      const written = TestBed.inject(MoneyCache).get<{
        budgetLines: (typeof lineA)[];
      }>(['budget', 'details', mockBudgetId]);
      expect(written?.data.budgetLines[0].checkedAt).toBe(
        '2024-01-20T12:00:00Z',
      );
    });

    it('gives each overlapping toggle its own outcome and rolls back the failed one', async () => {
      const firstCall$ = new Subject<{ data: typeof lineA }>();
      const secondCall$ = new Subject<{ data: typeof lineB }>();
      mockBudgetApi.toggleBudgetLineCheck$ = vi
        .fn()
        .mockReturnValueOnce(firstCall$)
        .mockReturnValueOnce(secondCall$);

      const first = service.toggleCheck('line-a');
      const second = service.toggleCheck('line-b');
      await vi.waitFor(() => {
        expect(mockBudgetApi.toggleBudgetLineCheck$).toHaveBeenCalledTimes(2);
      });

      secondCall$.next({
        data: { ...lineB, checkedAt: '2024-01-20T12:00:00Z' },
      });
      secondCall$.complete();
      firstCall$.error(new Error('Server down'));

      const transloco = TestBed.inject(TranslocoService);
      expect(await first).toEqual({
        status: 'failed',
        reason: transloco.translate('budget.forecastToggleError'),
      });
      expect(await second).toEqual({ status: 'applied' });
      expect(checkedAtOf('line-a')).toBeNull();
      expect(checkedAtOf('line-b')).toBe('2024-01-20T12:00:00Z');
    });
  });
});
