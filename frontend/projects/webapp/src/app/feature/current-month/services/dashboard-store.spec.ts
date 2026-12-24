import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { effect, provideZonelessChangeDetection, signal } from '@angular/core';
import { of, throwError, NEVER, Subject, type Observable } from 'rxjs';
import { DashboardStore, DASHBOARD_NOW } from './dashboard-store';
import {
  BudgetApi,
  type BudgetDetailsViewModel,
  type CheckTarget,
} from '@core/budget';
import { TransactionApi } from '@core/transaction/transaction-api';
import { AssetApi } from '@core/asset/asset-api';
import { UserSettingsStore } from '@core/user-settings';
import { Logger } from '@core/logging/logger';
import { PostHogService } from '@core/analytics/posthog';
import { FirstTransactionTracker } from '@core/transaction';
import { ApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { TranslocoService } from '@jsverse/transloco';
import type { Budget, BudgetLine, Transaction } from 'pulpe-shared';
import { API_ERROR_CODES, BudgetFormulas } from 'pulpe-shared';

// ── Fixed date: June 15, 2025 ──
const FIXED_DATE = new Date(2025, 5, 15);

// ── Mock factories ──
function createMockBudget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: 'budget-1',
    month: 6,
    year: 2025,
    description: '',
    templateId: 'template-1',
    endingBalance: 800,
    rollover: 0,
    remaining: 0,
    previousBudgetId: null,
    createdAt: '2025-06-01T00:00:00Z',
    updatedAt: '2025-06-01T00:00:00Z',
    ...overrides,
  } as Budget;
}

function createMockBudgetLine(overrides: Partial<BudgetLine>): BudgetLine {
  return {
    id: 'line-1',
    budgetId: 'budget-1',
    templateLineId: null,
    savingsGoalId: null,
    name: 'Test Line',
    amount: 100,
    kind: 'expense',
    recurrence: 'fixed',
    isManuallyAdjusted: false,
    checkedAt: null,
    createdAt: '2025-06-01T00:00:00Z',
    updatedAt: '2025-06-01T00:00:00Z',
    ...overrides,
  } as BudgetLine;
}

function createMockTransaction(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx-1',
    budgetId: 'budget-1',
    budgetLineId: null,
    name: 'Test Transaction',
    amount: 50,
    kind: 'expense',
    transactionDate: '2025-06-10T00:00:00Z',
    checkedAt: null,
    tagIds: [],
    createdAt: '2025-06-10T00:00:00Z',
    updatedAt: '2025-06-10T00:00:00Z',
    ...overrides,
  } as Transaction;
}

// ── Mock setup ──
function createMocks() {
  return {
    budgetApi: {
      getAllBudgets$: vi.fn().mockReturnValue(of([])),
      getBudgetWithDetails$: vi.fn(),
      getHistoryData$: vi.fn().mockReturnValue(of([])),
      toggleBudgetLineCheck$: vi.fn(),
    },
    transactionApi: {
      create$: vi.fn(),
      remove$: vi.fn(),
      toggleCheck$: vi.fn(),
    },
    logger: {
      error: vi.fn(),
      warn: vi.fn(),
      info: vi.fn(),
      debug: vi.fn(),
    },
    userSettingsStore: {
      // Resolved settings, because that is what unblocks the request: the
      // store asks the resource whether they are known rather than reading the
      // pay day, which is legitimately null for anyone on the calendar month.
      settings: signal<unknown>({ payDayOfMonth: 1 }),
      payDayOfMonth: signal<number | null>(1),
      isLoading: signal(false),
      error: signal<unknown>(undefined),
      reload: vi.fn(),
    },
    assetApi: {
      getNetWorth$: vi.fn().mockReturnValue(NEVER),
    },
    postHogService: {
      captureEvent: vi.fn(),
      isFeatureEnabled: vi.fn().mockReturnValue(false),
    },
    firstTransactionTracker: {
      isAwaitingFirstTransaction: signal(false),
      load: vi.fn().mockResolvedValue(undefined),
    },
  };
}

type BudgetApiMock = ReturnType<typeof createMocks>['budgetApi'];

/** What the server holds: this month in the list, and its details. */
function serveMonth(
  budgetApi: BudgetApiMock,
  {
    budget = createMockBudget(),
    ...details
  }: Partial<BudgetDetailsViewModel> & { budget?: Budget },
): void {
  budgetApi.getAllBudgets$.mockReturnValue(of([budget]));
  budgetApi.getBudgetWithDetails$.mockReturnValue(
    of({
      ...budget,
      transactions: [],
      budgetLines: [],
      separatedAccounts: [],
      ...details,
    }),
  );
}

function refuseMonth(budgetApi: BudgetApiMock, error: unknown): void {
  budgetApi.getAllBudgets$.mockReturnValue(throwError(() => error));
  budgetApi.getBudgetWithDetails$.mockReturnValue(throwError(() => error));
}

const forecast = (id: string): CheckTarget => ({ source: 'budgetLine', id });
const movement = (id: string): CheckTarget => ({ source: 'transaction', id });
const REFUSED = { status: 'failed', reason: expect.any(String) };

function setup(mocks = createMocks(), now: Date = FIXED_DATE) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      DashboardStore,
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      { provide: BudgetApi, useValue: mocks.budgetApi },
      { provide: TransactionApi, useValue: mocks.transactionApi },
      { provide: AssetApi, useValue: mocks.assetApi },
      { provide: UserSettingsStore, useValue: mocks.userSettingsStore },
      { provide: Logger, useValue: mocks.logger },
      { provide: PostHogService, useValue: mocks.postHogService },
      {
        provide: FirstTransactionTracker,
        useValue: mocks.firstTransactionTracker,
      },
      { provide: DASHBOARD_NOW, useValue: () => new Date(now) },
    ],
  });

  const store = TestBed.inject(DashboardStore);
  return { store, ...mocks };
}

async function setupWithBudgetAndWait(
  budget = createMockBudget(),
  budgetLines: BudgetLine[] = [],
  transactions: Transaction[] = [],
  now: Date = FIXED_DATE,
) {
  const mocks = createMocks();
  serveMonth(mocks.budgetApi, { budget, transactions, budgetLines });
  const result = setup(mocks, now);

  TestBed.tick();
  await vi.waitFor(() => {
    const data = result.store.budget();
    expect(data?.id).toBe(budget.id);
    expect(data?.budgetLines.length).toBe(budgetLines.length);
    expect(data?.transactions.length).toBe(transactions.length);
  });

  return result;
}

describe('DashboardStore - the month is found through the list', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should show no empty month between the list and the details', async () => {
    const mocks = createMocks();
    serveMonth(mocks.budgetApi, {});
    const { store } = setup(mocks);
    const seen = new Set<string>();
    TestBed.runInInjectionContext(() =>
      effect(() => {
        if (store.isBudgetMissing()) seen.add('no budget');
        else if (store.budget()) seen.add('month');
        else seen.add(store.isLoading() ? 'loading' : 'nothing');
      }),
    );

    TestBed.tick();
    await vi.waitFor(() => expect(store.budget()?.id).toBe('budget-1'));
    TestBed.tick();

    expect([...seen]).toEqual(['loading', 'month']);
  });

  it('should read only the month again after a check', async () => {
    const line = createMockBudgetLine({ id: 'line-a' });
    const { store, budgetApi } = await setupWithBudgetAndWait(
      createMockBudget(),
      [line],
    );
    budgetApi.toggleBudgetLineCheck$.mockReturnValue(
      of({ data: { ...line, checkedAt: '2025-06-15T12:00:00Z' } }),
    );
    const historyReads = budgetApi.getHistoryData$.mock.calls.length;

    await store.setChecked(forecast('line-a'), true);
    await vi.waitFor(() =>
      expect(budgetApi.getBudgetWithDetails$).toHaveBeenCalledTimes(2),
    );
    await vi.waitFor(() => expect(store.isLoading()).toBe(false));

    expect(budgetApi.getAllBudgets$).toHaveBeenCalledOnce();
    expect(budgetApi.getHistoryData$).toHaveBeenCalledTimes(historyReads);
  });

  it('should keep the figures after a check on a page left open for a while', async () => {
    const line = createMockBudgetLine({ id: 'line-a' });
    const { store, budgetApi } = await setupWithBudgetAndWait(
      createMockBudget(),
      [line],
    );
    const later = Date.now() + 20 * 60_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    budgetApi.getAllBudgets$.mockReturnValue(NEVER);
    budgetApi.toggleBudgetLineCheck$.mockReturnValue(
      of({ data: { ...line, checkedAt: '2025-06-15T12:00:00Z' } }),
    );

    await store.setChecked(forecast('line-a'), true);
    await vi.waitFor(() =>
      expect(budgetApi.getAllBudgets$).toHaveBeenCalledTimes(2),
    );

    expect(store.budget()?.id).toBe('budget-1');
  });

  it('should find the month of the new period, created meanwhile on another device', async () => {
    const now = new Date(FIXED_DATE);
    const { store, budgetApi } = await setupWithBudgetAndWait(
      createMockBudget(),
      [],
      [],
      now,
    );
    serveMonth(budgetApi, {
      budget: createMockBudget({ id: 'july', month: 7 }),
    });

    now.setMonth(6);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));

    await vi.waitFor(() => expect(store.budget()?.id).toBe('july'));
  });
});

// ── Section 1: Business Scenarios ──
describe('DashboardStore - Business Scenarios', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('User can see their financial situation', () => {
    it('should compute totalAvailable as income + rollover', async () => {
      const budget = createMockBudget({ rollover: 200 });
      const lines = [
        createMockBudgetLine({
          id: 'inc-1',
          kind: 'income',
          amount: 5000,
        }),
      ];
      const { store } = await setupWithBudgetAndWait(budget, lines, []);

      expect(store.rolloverAmount()).toBe(200);
      expect(store.totalAvailable()).toBe(5200);
    });

    it('should compute totalExpenses using envelope logic', async () => {
      const budget = createMockBudget();
      const lines = [
        createMockBudgetLine({
          id: 'exp-1',
          kind: 'expense',
          amount: 300,
        }),
      ];
      const txs = [
        createMockTransaction({
          id: 'tx-alloc',
          budgetLineId: 'exp-1',
          amount: 100,
        }),
        createMockTransaction({
          id: 'tx-free',
          budgetLineId: null,
          amount: 50,
        }),
      ];
      const { store } = await setupWithBudgetAndWait(budget, lines, txs);

      // Envelope: max(300, 100) = 300, free: 50 → total = 350
      const expected = BudgetFormulas.calculateTotalExpenses(lines, txs);
      expect(store.totalExpenses()).toBe(expected);
      expect(store.totalExpenses()).toBe(350);
    });

    it('should compute remaining as available - expenses', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({
          id: 'inc-1',
          kind: 'income',
          amount: 3000,
        }),
        createMockBudgetLine({
          id: 'exp-1',
          kind: 'expense',
          amount: 1000,
        }),
      ];
      const { store } = await setupWithBudgetAndWait(budget, lines, []);

      // available = 3000 + 0 = 3000, expenses = 1000, remaining = 2000
      expect(store.remaining()).toBe(2000);
    });

    it('should return rollover from budget data', async () => {
      const budget = createMockBudget({ rollover: -150 });
      const { store } = await setupWithBudgetAndWait(budget, [], []);

      expect(store.rolloverAmount()).toBe(-150);
    });
  });

  describe('Loading states', () => {
    it('should report isInitialLoading true when first loading', () => {
      const mocks = createMocks();
      mocks.budgetApi.getAllBudgets$.mockReturnValue(NEVER);
      const { store } = setup(mocks);

      expect(store.isInitialLoading()).toBe(true);
    });

    it('should report isInitialLoading false when data is available', async () => {
      const { store } = await setupWithBudgetAndWait(
        createMockBudget(),
        [],
        [],
      );

      expect(store.budget()).not.toBeNull();
      expect(store.isInitialLoading()).toBe(false);
    });
  });

  describe('User can reconcile their accounts', () => {
    const CHECKED_AT = '2025-06-02T08:00:00Z';

    it('should expose the realized position of the loaded month', async () => {
      const budget = createMockBudget({ rollover: -120.5 });
      const lines = [
        createMockBudgetLine({
          id: 'salary',
          kind: 'income',
          amount: 5000,
          checkedAt: CHECKED_AT,
        }),
        createMockBudgetLine({
          id: 'rent',
          kind: 'expense',
          amount: 1500,
          checkedAt: CHECKED_AT,
        }),
        createMockBudgetLine({
          id: 'pillar',
          kind: 'saving',
          amount: 300,
          checkedAt: CHECKED_AT,
        }),
        createMockBudgetLine({ id: 'groceries', kind: 'expense', amount: 600 }),
      ];
      const transactions = [
        createMockTransaction({
          id: 'gift',
          kind: 'income',
          amount: 0.1,
          checkedAt: CHECKED_AT,
        }),
        createMockTransaction({
          id: 'coffee',
          kind: 'expense',
          amount: 0.2,
          checkedAt: CHECKED_AT,
        }),
        createMockTransaction({ id: 'pending', kind: 'expense', amount: 999 }),
      ];

      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
      );

      expect(store.realizedExpenses()).toBeCloseTo(1800.2, 10);
      expect(store.realizedBalance()).toBeCloseTo(3079.4, 10);
    });

    it('should move the realized balance to the typed total once the adjustment is recorded', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({
          id: 'salary',
          kind: 'income',
          amount: 4200,
          checkedAt: CHECKED_AT,
        }),
      ];
      const adjustment = createMockTransaction({
        id: 'adjustment',
        name: 'Ajustement',
        kind: 'expense',
        amount: 49.65,
        checkedAt: '2025-06-15T10:00:00.000Z',
      });
      const { store, budgetApi, transactionApi } = await setupWithBudgetAndWait(
        budget,
        lines,
        [],
      );
      transactionApi.create$.mockReturnValue(
        of({ success: true, data: adjustment }),
      );
      // The refresh that follows the write fails: the write still happened.
      refuseMonth(budgetApi, new Error('offline'));

      const outcome = await store.addTransaction({
        budgetId: 'budget-1',
        name: 'Ajustement',
        amount: 49.65,
        kind: 'expense',
        checkedAt: '2025-06-15T10:00:00.000Z',
      });

      expect(outcome).toEqual({ transactionId: 'adjustment' });
      expect(transactionApi.create$).toHaveBeenCalledTimes(1);
      expect(store.realizedBalance()).toBeCloseTo(4150.35, 10);
      expect(store.recentTransactions().map((tx) => tx.id)).toContain(
        'adjustment',
      );
    });

    it('should keep an entry written to another month out of the loaded one', async () => {
      const { store, budgetApi, transactionApi } = await setupWithBudgetAndWait(
        createMockBudget({ rollover: 0 }),
        [],
        [],
      );
      transactionApi.create$.mockReturnValue(
        of({
          success: true,
          data: createMockTransaction({
            id: 'previous-month-adjustment',
            budgetId: 'budget-previous',
            kind: 'income',
            amount: 12.5,
            checkedAt: CHECKED_AT,
          }),
        }),
      );
      // Only the store's own patch can then reach the loaded month.
      refuseMonth(budgetApi, new Error('offline'));

      const outcome = await store.addTransaction({
        budgetId: 'budget-previous',
        name: 'Ajustement',
        amount: 12.5,
        kind: 'income',
        checkedAt: CHECKED_AT,
      });

      expect(outcome).toEqual({ transactionId: 'previous-month-adjustment' });
      expect(store.transactions()).toEqual([]);
      expect(store.realizedBalance()).toBe(0);
    });
  });

  describe('User can manage transactions', () => {
    it('should add a transaction and update data', async () => {
      const budget = createMockBudget();
      const newTx = createMockTransaction({
        id: 'tx-new',
        name: 'Courses',
        amount: 80,
      });

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [],
      });
      mocks.transactionApi.create$.mockReturnValue(
        of({ success: true, data: newTx }),
      );
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.budget()).not.toBeNull();
      });

      await store.addTransaction({
        budgetId: 'budget-1',
        name: 'Courses',
        amount: 80,
        kind: 'expense',
      });

      expect(mocks.transactionApi.create$).toHaveBeenCalled();
      expect(store.transactions().length).toBe(1);
      expect(store.transactions()[0].id).toBe('tx-new');
      expect(mocks.postHogService.captureEvent).not.toHaveBeenCalled();
    });

    it('should put a movement created on a separated account in its section, outside the budget totals', async () => {
      const budget = createMockBudget();
      const section = {
        accountId: 'chantier',
        accountName: 'Chantier Dupont',
        budgetLines: [],
        transactions: [],
      };
      const newTx = createMockTransaction({
        id: 'tx-sep',
        amount: 80,
        accountId: 'chantier',
      });

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [],
        separatedAccounts: [section],
      });
      mocks.transactionApi.create$.mockReturnValue(
        of({ success: true, data: newTx }),
      );
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.budget()).not.toBeNull();
      });

      await store.addTransaction({
        budgetId: 'budget-1',
        name: 'Carreleur',
        amount: 80,
        kind: 'expense',
        accountId: 'chantier',
      });

      expect(store.transactions()).toEqual([]);
      expect(store.totalExpenses()).toBe(0);
      expect(
        store.separatedAccounts()[0].transactions.map((t) => t.id),
      ).toEqual(['tx-sep']);
    });

    it('should keep sections in name order when a movement opens a new one', async () => {
      const budget = createMockBudget();
      const zeta = {
        accountId: 'zeta',
        accountName: 'Zeta',
        budgetLines: [],
        transactions: [
          createMockTransaction({ id: 'tx-zeta', accountId: 'zeta' }),
        ],
      };
      const newTx = createMockTransaction({
        id: 'tx-atelier',
        accountId: 'atelier',
      });

      const mocks = createMocks();
      mocks.postHogService.isFeatureEnabled.mockReturnValue(true);
      mocks.assetApi.getNetWorth$.mockReturnValue(
        of({
          data: {
            assets: [
              { id: 'atelier', name: 'Atelier', separatedFromBudget: true },
            ],
          },
        }),
      );
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [],
        separatedAccounts: [zeta],
      });
      mocks.transactionApi.create$.mockReturnValue(
        of({ success: true, data: newTx }),
      );
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.budget()).not.toBeNull();
      });

      await store.addTransaction({
        budgetId: 'budget-1',
        name: 'Bois',
        amount: 80,
        kind: 'expense',
        accountId: 'atelier',
      });

      expect(store.separatedAccounts().map((s) => s.accountName)).toEqual([
        'Atelier',
        'Zeta',
      ]);
    });

    it('should not insert transaction and should set error signal when addTransaction fails', async () => {
      const budget = createMockBudget();
      const existingTx = createMockTransaction({ id: 'tx-existing' });

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [existingTx],
        budgetLines: [],
      });
      mocks.transactionApi.create$.mockReturnValue(
        throwError(() => new Error('API error')),
      );
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.transactions().length).toBe(1);
      });

      // cachedMutation.mutate() never rejects — the reason comes back returned.
      const outcome = await store.addTransaction({
        budgetId: 'budget-1',
        name: 'Fail',
        amount: 100,
        kind: 'expense',
      });

      // Should rollback to original data (via onError)
      expect(store.transactions().length).toBe(1);
      expect(store.transactions()[0].id).toBe('tx-existing');
      expect(outcome).toEqual({ reason: expect.any(String) });
      expect(mocks.postHogService.captureEvent).not.toHaveBeenCalled();
    });

    // A refused withdrawal has a precise reason the user must read: it says the
    // income was NOT created. Kept in the store's return value, not in `error`,
    // which the dashboard renders as a full-screen "could not load" card.
    it('hands back the localized reason when the server refuses a withdrawal', async () => {
      const budget = createMockBudget();
      const refusal = new ApiError(
        'insufficient',
        API_ERROR_CODES.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE,
        422,
        undefined,
      );

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [],
      });
      mocks.transactionApi.create$.mockReturnValue(throwError(() => refusal));
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.budget()).not.toBeNull();
      });

      const outcome = await store.addTransaction({
        budgetId: 'budget-1',
        name: 'Retrait Maison',
        amount: 100,
        kind: 'income',
        sourceSavingsGoalId: '11111111-1111-4111-8111-111111111111',
      });

      const localizer = TestBed.inject(ApiErrorLocalizer);
      expect(outcome).toEqual({ reason: localizer.localizeApiError(refusal) });
      expect(store.error()).toBeUndefined();
    });

    // What the confirmation toast promises. A transaction recorded by mistake
    // was previously only removable from another page, so the id has to survive
    // the create for the undo to have anything to delete.
    it('should hand back the created id so the write can be undone', async () => {
      const budget = createMockBudget();
      const newTx = createMockTransaction({ id: 'tx-new', name: 'Courses' });

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [],
      });
      mocks.transactionApi.create$.mockReturnValue(
        of({ success: true, data: newTx }),
      );
      mocks.transactionApi.remove$.mockReturnValue(of(undefined));
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.budget()).not.toBeNull();
      });

      const outcome = await store.addTransaction({
        budgetId: 'budget-1',
        name: 'Courses',
        amount: 80,
        kind: 'expense',
      });
      expect(outcome).toEqual({ transactionId: 'tx-new' });

      const refusal = await store.deleteTransaction('tx-new');

      expect(refusal).toBeNull();
      expect(mocks.transactionApi.remove$).toHaveBeenCalledWith('tx-new');
      expect(store.transactions()).toEqual([]);
    });

    describe('movement of a separated account', () => {
      async function setupSeparated(deleteResult: Observable<unknown>) {
        const sepTx = createMockTransaction({
          id: 'tx-sep',
          accountId: 'chantier',
        });
        const mocks = createMocks();
        serveMonth(mocks.budgetApi, {
          budget: createMockBudget(),
          transactions: [],
          budgetLines: [],
          separatedAccounts: [
            {
              accountId: 'chantier',
              accountName: 'Chantier Dupont',
              budgetLines: [],
              transactions: [sepTx],
            },
          ],
        });
        mocks.transactionApi.remove$.mockReturnValue(deleteResult);
        const { store } = setup(mocks);
        TestBed.tick();
        await vi.waitFor(() => {
          expect(store.separatedAccounts()).toHaveLength(1);
        });
        return { store, sepTx, transactionApi: mocks.transactionApi };
      }

      it('should undo it from its section', async () => {
        const { store, transactionApi } = await setupSeparated(of(undefined));

        expect(await store.deleteTransaction('tx-sep')).toBeNull();

        expect(transactionApi.remove$).toHaveBeenCalledWith('tx-sep');
        expect(store.separatedAccounts()).toEqual([]);
      });

      it('should put it back in its section when the undo fails', async () => {
        const { store, sepTx } = await setupSeparated(
          throwError(() => new Error('API error')),
        );

        expect(await store.deleteTransaction('tx-sep')).toBeTruthy();

        expect(store.separatedAccounts()[0].transactions).toEqual([sepTx]);
        expect(store.transactions()).toEqual([]);
      });
    });

    it('should put the transaction back when the undo fails', async () => {
      const budget = createMockBudget();
      const existingTx = createMockTransaction({ id: 'tx-existing' });

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [existingTx],
        budgetLines: [],
      });
      mocks.transactionApi.remove$.mockReturnValue(
        throwError(() => new Error('API error')),
      );
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.transactions().length).toBe(1);
      });

      const refusal = await store.deleteTransaction('tx-existing');

      expect(refusal).toBeTruthy();
      expect(store.transactions()).toEqual([existingTx]);
    });
  });

  describe('User can point a movement from the reconciliation', () => {
    async function setupWithMovement(toggle: Observable<unknown>) {
      const tx = createMockTransaction({ id: 'tx-point', checkedAt: null });
      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget: createMockBudget(),
        transactions: [tx],
        budgetLines: [],
      });
      mocks.transactionApi.toggleCheck$.mockReturnValue(toggle);
      const { store } = setup(mocks);
      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.transactions().length).toBe(1);
      });
      return {
        store,
        tx,
        budgetApi: mocks.budgetApi,
        transactionApi: mocks.transactionApi,
      };
    }

    it('should point it through the transaction toggle', async () => {
      const { store, transactionApi } = await setupWithMovement(
        of({
          success: true,
          data: createMockTransaction({
            id: 'tx-point',
            checkedAt: '2025-06-15T12:00:00Z',
          }),
        }),
      );

      expect(await store.setChecked(movement('tx-point'), true)).toEqual({
        status: 'applied',
      });
      expect(transactionApi.toggleCheck$).toHaveBeenCalledWith('tx-point');
      expect(store.transactions()[0].checkedAt).not.toBeNull();
    });

    it('should point a movement of a separated account in its section, never in the budget list', async () => {
      const sepTx = createMockTransaction({
        id: 'tx-sep',
        accountId: 'chantier',
        checkedAt: null,
      });
      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget: createMockBudget(),
        transactions: [],
        budgetLines: [],
        separatedAccounts: [
          {
            accountId: 'chantier',
            accountName: 'Chantier Dupont',
            budgetLines: [],
            transactions: [sepTx],
          },
        ],
      });
      mocks.transactionApi.toggleCheck$.mockReturnValue(
        of({
          success: true,
          data: { ...sepTx, checkedAt: '2025-06-15T12:00:00Z' },
        }),
      );
      const { store } = setup(mocks);
      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.separatedAccounts()).toHaveLength(1);
      });

      expect(await store.setChecked(movement('tx-sep'), true)).toEqual({
        status: 'applied',
      });

      expect(mocks.transactionApi.toggleCheck$).toHaveBeenCalledWith('tx-sep');
      expect(store.transactions()).toEqual([]);
      expect(
        store.separatedAccounts()[0].transactions[0].checkedAt,
      ).not.toBeNull();
    });

    it('should leave it unpointed and give a reason when the toggle fails', async () => {
      const { store } = await setupWithMovement(
        throwError(() => new Error('API error')),
      );

      expect(await store.setChecked(movement('tx-point'), true)).toEqual(
        REFUSED,
      );
      expect(store.transactions()[0].checkedAt).toBeNull();
    });
  });

  describe('User can unpoint a movement pointed in the reconciliation', () => {
    async function setupPointed(
      toggle: Observable<unknown>,
      checkedAt: string | null = '2026-04-10T10:00:00.000Z',
    ) {
      const tx = createMockTransaction({ id: 'tx-undo', checkedAt });
      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget: createMockBudget(),
        transactions: [tx],
        budgetLines: [],
      });
      mocks.transactionApi.toggleCheck$.mockReturnValue(toggle);
      const { store } = setup(mocks);
      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.transactions().length).toBe(1);
      });
      return {
        store,
        budgetApi: mocks.budgetApi,
        transactionApi: mocks.transactionApi,
      };
    }

    it('should write the uncheck through the transaction toggle', async () => {
      const { store, transactionApi } = await setupPointed(
        of({
          success: true,
          data: createMockTransaction({ id: 'tx-undo', checkedAt: null }),
        }),
      );

      expect(await store.setChecked(movement('tx-undo'), false)).toEqual({
        status: 'applied',
      });
      expect(transactionApi.toggleCheck$).toHaveBeenCalledWith('tx-undo');
      expect(store.transactions()[0].checkedAt).toBeNull();
    });

    it('should ignore a movement that is not pointed', async () => {
      const { store, transactionApi } = await setupPointed(
        of({
          success: true,
          data: createMockTransaction({ id: 'tx-undo', checkedAt: null }),
        }),
        null,
      );

      expect(await store.setChecked(movement('tx-undo'), false)).toEqual({
        status: 'skipped',
      });
      expect(transactionApi.toggleCheck$).not.toHaveBeenCalled();
    });

    it('should give the pointed state back and a reason when the toggle fails', async () => {
      const { store } = await setupPointed(
        throwError(() => new Error('API error')),
      );

      expect(await store.setChecked(movement('tx-undo'), false)).toEqual(
        REFUSED,
      );
      expect(store.transactions()[0].checkedAt).toBe(
        '2026-04-10T10:00:00.000Z',
      );
    });
  });

  describe('Forecasts of a separated account to point', () => {
    it('lists them after the budget ones, counts them, and points them in their section', async () => {
      const budget = createMockBudget();
      const budgetLine = createMockBudgetLine({ id: 'line-budget' });
      const sepLine = createMockBudgetLine({
        id: 'line-sep',
        accountId: 'chantier',
      });
      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [budgetLine],
        separatedAccounts: [
          {
            accountId: 'chantier',
            accountName: 'Chantier Dupont',
            budgetLines: [sepLine],
            transactions: [],
          },
        ],
      });
      mocks.budgetApi.toggleBudgetLineCheck$.mockReturnValue(
        of({
          success: true,
          data: { ...sepLine, checkedAt: '2025-06-15T12:00:00Z' },
        }),
      );
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.budget()).not.toBeNull();
      });

      expect(store.uncheckedForecasts().map((l) => l.id)).toEqual([
        'line-budget',
        'line-sep',
      ]);
      expect(store.forecastsTotalCount()).toBe(2);
      expect(store.separatedAccountNameByLineId().get('line-sep')).toBe(
        'Chantier Dupont',
      );

      await store.setChecked(forecast('line-sep'), true);

      expect(store.uncheckedForecasts().map((l) => l.id)).toEqual([
        'line-budget',
      ]);
      expect(store.forecastsTotalCount()).toBe(2);
    });
  });

  describe('User can check budget lines', () => {
    it('should optimistically set checkedAt when checking unchecked line', async () => {
      const budget = createMockBudget();
      const line = createMockBudgetLine({
        id: 'line-check',
        checkedAt: null,
      });

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [line],
      });
      mocks.budgetApi.toggleBudgetLineCheck$.mockReturnValue(
        of({
          success: true,
          data: { ...line, checkedAt: '2025-06-15T12:00:00Z' },
        }),
      );
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.budgetLines().length).toBe(1);
      });

      await store.setChecked(forecast('line-check'), true);

      expect(store.budgetLines()[0].checkedAt).not.toBeNull();
    });

    it('should be a no-op for already-checked items', async () => {
      const budget = createMockBudget();
      const line = createMockBudgetLine({
        id: 'line-already-checked',
        checkedAt: '2025-06-10T00:00:00Z',
      });

      const { store, budgetApi } = await setupWithBudgetAndWait(
        budget,
        [line],
        [],
      );

      await store.setChecked(forecast('line-already-checked'), true);

      expect(budgetApi.toggleBudgetLineCheck$).not.toHaveBeenCalled();
      expect(store.budgetLines()[0].checkedAt).toBe('2025-06-10T00:00:00Z');
    });

    it('should be a no-op for a tap on an item still being checked (dedup)', async () => {
      const budget = createMockBudget();
      const line = createMockBudgetLine({
        id: 'line-dedup',
        checkedAt: null,
      });

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [line],
      });
      // Never resolves — keeps the first call in-flight
      mocks.budgetApi.toggleBudgetLineCheck$.mockReturnValue(NEVER);
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.budgetLines().length).toBe(1);
      });

      // Fire first call (will stay pending)
      store.setChecked(forecast('line-dedup'), true);

      // Second call should be a no-op
      await store.setChecked(forecast('line-dedup'), true);

      expect(mocks.budgetApi.toggleBudgetLineCheck$).toHaveBeenCalledTimes(1);
    });

    it('should drop checked line from uncheckedForecasts immediately and ignore a second tap', async () => {
      const budget = createMockBudget();
      const lines = [
        createMockBudgetLine({
          id: 'line-a',
          recurrence: 'fixed',
          checkedAt: null,
        }),
        createMockBudgetLine({
          id: 'line-b',
          recurrence: 'one_off',
          checkedAt: null,
        }),
      ];

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: lines,
      });
      // Never resolves — keeps the mutation in flight
      mocks.budgetApi.toggleBudgetLineCheck$.mockReturnValue(NEVER);
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.uncheckedForecasts().length).toBe(2);
      });

      // Check line-a — store applies optimistic checkedAt, line drops from
      // uncheckedForecasts immediately. Component owns the exit animation.
      store.setChecked(forecast('line-a'), true);

      await vi.waitFor(() => {
        expect(store.uncheckedForecasts().length).toBe(1);
        expect(store.uncheckedForecasts()[0].id).toBe('line-b');
      });

      await store.setChecked(forecast('line-a'), false);
      expect(mocks.budgetApi.toggleBudgetLineCheck$).toHaveBeenCalledTimes(1);
    });

    it('should rollback on API error and accept a new tap', async () => {
      const budget = createMockBudget();
      const line = createMockBudgetLine({
        id: 'line-fail',
        checkedAt: null,
        recurrence: 'fixed',
      });

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [line],
      });
      mocks.budgetApi.toggleBudgetLineCheck$.mockReturnValue(
        throwError(() => new Error('Toggle failed')),
      );
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.budgetLines().length).toBe(1);
      });

      const outcome = await store.setChecked(forecast('line-fail'), true);

      // Hands the reason back to the caller, which is what raises the snackbar —
      // the `error` signal would collapse the whole page into a "could not load"
      // card.
      expect(outcome).toEqual(REFUSED);
      expect(store.error()).toBeUndefined();
      // Should rollback checkedAt to null
      expect(store.budgetLines()[0].checkedAt).toBeNull();
      expect(store.uncheckedForecasts().length).toBe(1);
      await store.setChecked(forecast('line-fail'), true);
      expect(mocks.budgetApi.toggleBudgetLineCheck$).toHaveBeenCalledTimes(2);
    });

    it('should handle two rapid calls for different items independently', async () => {
      const budget = createMockBudget();
      const lines = [
        createMockBudgetLine({
          id: 'line-x',
          recurrence: 'fixed',
          checkedAt: null,
        }),
        createMockBudgetLine({
          id: 'line-y',
          recurrence: 'one_off',
          checkedAt: null,
        }),
      ];

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: lines,
      });
      mocks.budgetApi.toggleBudgetLineCheck$.mockImplementation((id: string) =>
        of({
          success: true,
          data: {
            ...lines.find((line) => line.id === id)!,
            checkedAt: '2025-06-15T12:00:00Z',
          },
        }),
      );
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.uncheckedForecasts().length).toBe(2);
      });

      // Fire both concurrently
      await Promise.all([
        store.setChecked(forecast('line-x'), true),
        store.setChecked(forecast('line-y'), true),
      ]);

      expect(mocks.budgetApi.toggleBudgetLineCheck$).toHaveBeenCalledTimes(2);
      expect(store.budgetLines()[0].checkedAt).not.toBeNull();
      expect(store.budgetLines()[1].checkedAt).not.toBeNull();
      // Lines drop from uncheckedForecasts immediately (component owns exit animation)
      expect(store.uncheckedForecasts().length).toBe(0);
      // Both answered: a new tap goes through
      await store.setChecked(forecast('line-x'), false);
      expect(mocks.budgetApi.toggleBudgetLineCheck$).toHaveBeenCalledTimes(3);
    });

    it('should keep a check on screen, and refuse a second tap, when a refetch lands before its answer (PUL-148)', async () => {
      const budget = createMockBudget();
      const lineA = createMockBudgetLine({
        id: 'line-a',
        recurrence: 'fixed',
        checkedAt: null,
      });

      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [lineA],
      });

      // Subject lets us resolve the mutation on demand to simulate slow API
      const toggleSubject = new Subject<{ data: BudgetLine }>();
      mocks.budgetApi.toggleBudgetLineCheck$.mockReturnValue(
        toggleSubject.asObservable(),
      );

      const { store } = setup(mocks);
      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.budgetLines().length).toBe(1);
      });

      // 1. Click
      store.setChecked(forecast('line-a'), true);

      // Verify optimistic state is set
      await vi.waitFor(() => {
        expect(store.budgetLines()[0].checkedAt).not.toBeNull();
      });
      expect(store.budgetLines()[0].checkedAt).not.toBeNull();
      expect(store.uncheckedForecasts().some((l) => l.id === 'line-a')).toBe(
        false,
      );

      // 2. SWR refetch returns line still unchecked (server hasn't saved yet)
      serveMonth(mocks.budgetApi, {
        budget,
        transactions: [],
        budgetLines: [{ ...lineA, checkedAt: null }],
      });
      store.refreshData();
      await vi.waitFor(() => {
        expect(mocks.budgetApi.getBudgetWithDetails$).toHaveBeenCalledTimes(2);
      });

      // The check is still on screen, and a second tap is still ignored
      await vi.waitFor(() => expect(store.isLoading()).toBe(false));
      expect(store.budgetLines()[0].checkedAt).not.toBeNull();
      await store.setChecked(forecast('line-a'), true);
      expect(mocks.budgetApi.toggleBudgetLineCheck$).toHaveBeenCalledTimes(1);

      // 3. Mutation resolves successfully (server saved the toggle)
      toggleSubject.next({
        data: { ...lineA, checkedAt: '2025-06-15T12:00:00Z' },
      });
      toggleSubject.complete();

      // 4. The row is free again: the line the refetch brings back unchecked
      //    can be checked
      mocks.budgetApi.toggleBudgetLineCheck$.mockReturnValue(
        of({ success: true, data: lineA }),
      );
      await vi.waitFor(
        async () => {
          await store.setChecked(forecast('line-a'), true);
          expect(mocks.budgetApi.toggleBudgetLineCheck$).toHaveBeenCalledTimes(
            2,
          );
        },
        { timeout: 1500 },
      );
    });
  });

  describe('User can undo a check', () => {
    it('should clear checkedAt and put the line back in the unchecked list', async () => {
      const budget = createMockBudget();
      const line = createMockBudgetLine({
        id: 'line-undo',
        checkedAt: '2025-06-15T12:00:00Z',
      });

      const { store, budgetApi } = await setupWithBudgetAndWait(
        budget,
        [line],
        [],
      );
      budgetApi.toggleBudgetLineCheck$.mockReturnValue(
        of({ success: true, data: { ...line, checkedAt: null } }),
      );

      const outcome = await store.setChecked(forecast('line-undo'), false);

      expect(outcome).toEqual({ status: 'applied' });
      expect(store.budgetLines()[0].checkedAt).toBeNull();
      expect(store.uncheckedForecasts().length).toBe(1);
    });

    it('should restore the original timestamp when the undo is refused', async () => {
      const budget = createMockBudget();
      const line = createMockBudgetLine({
        id: 'line-undo-fail',
        checkedAt: '2025-06-15T12:00:00Z',
      });

      const { store, budgetApi } = await setupWithBudgetAndWait(
        budget,
        [line],
        [],
      );
      budgetApi.toggleBudgetLineCheck$.mockReturnValue(
        throwError(() => new Error('Toggle failed')),
      );

      const outcome = await store.setChecked(forecast('line-undo-fail'), false);

      expect(outcome).toEqual(REFUSED);
      expect(store.budgetLines()[0].checkedAt).toBe('2025-06-15T12:00:00Z');
      await store.setChecked(forecast('line-undo-fail'), false);
      expect(budgetApi.toggleBudgetLineCheck$).toHaveBeenCalledTimes(2);
    });

    it('should report failure rather than silence when there is nothing to undo', async () => {
      const budget = createMockBudget();
      const line = createMockBudgetLine({
        id: 'line-never-checked',
        checkedAt: null,
      });

      const { store, budgetApi } = await setupWithBudgetAndWait(
        budget,
        [line],
        [],
      );

      const outcome = await store.setChecked(
        forecast('line-never-checked'),
        false,
      );

      expect(outcome).toEqual(REFUSED);
      expect(budgetApi.toggleBudgetLineCheck$).not.toHaveBeenCalled();
    });
  });

  describe('Computed selectors', () => {
    it('should return recentTransactions sorted by date desc, limited to 5', async () => {
      const budget = createMockBudget();
      const txs = Array.from({ length: 8 }, (_, i) =>
        createMockTransaction({
          id: `tx-${i}`,
          name: `TX ${i}`,
          transactionDate: `2025-06-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
        }),
      );
      const { store } = await setupWithBudgetAndWait(budget, [], txs);

      const recent = store.recentTransactions();
      expect(recent.length).toBe(5);
      // Most recent first (tx-7 is June 8, tx-6 is June 7, etc.)
      expect(recent[0].id).toBe('tx-7');
      expect(recent[4].id).toBe('tx-3');
    });

    it('should filter uncheckedForecasts by recurrence and checkedAt', async () => {
      const budget = createMockBudget();
      const lines = [
        createMockBudgetLine({
          id: 'fixed-unchecked',
          recurrence: 'fixed',
          checkedAt: null,
        }),
        createMockBudgetLine({
          id: 'one-off-unchecked',
          recurrence: 'one_off',
          checkedAt: null,
        }),
        createMockBudgetLine({
          id: 'fixed-checked',
          recurrence: 'fixed',
          checkedAt: '2025-06-01T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(budget, lines, []);

      const unchecked = store.uncheckedForecasts();
      expect(unchecked.length).toBe(2);
      expect(unchecked.map((l) => l.id)).toEqual([
        'fixed-unchecked',
        'one-off-unchecked',
      ]);
    });

    it('should list outflow forecasts before income, largest first', async () => {
      const budget = createMockBudget();
      const lines = [
        createMockBudgetLine({
          id: 'salary',
          kind: 'income',
          amount: 3500,
          checkedAt: null,
        }),
        createMockBudgetLine({
          id: 'groceries',
          kind: 'expense',
          amount: 400,
          checkedAt: null,
        }),
        createMockBudgetLine({
          id: 'rent',
          kind: 'expense',
          amount: 1200,
          checkedAt: null,
        }),
      ];
      const { store } = await setupWithBudgetAndWait(budget, lines, []);

      // Sorting on amount alone put the salary first on a card that asks what
      // has been spent — the biggest number, and the least relevant one.
      expect(store.uncheckedForecasts().map((l) => l.id)).toEqual([
        'rent',
        'groceries',
        'salary',
      ]);
    });

    it('should report the month within plan when nothing has gone beyond it', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 1000 }),
        createMockBudgetLine({ id: 'exp-1', kind: 'expense', amount: 900 }),
      ];
      const { store } = await setupWithBudgetAndWait(budget, lines, []);

      expect(store.paceStatus()).toBe('within-plan');
    });

    it('should stay on-track when unplanned spending trails the elapsed month', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({
          id: 'inc-1',
          kind: 'income',
          amount: 1000,
        }),
        createMockBudgetLine({
          id: 'exp-1',
          kind: 'expense',
          amount: 500,
        }),
      ];
      // The plan leaves 500 free. 100 of it has gone on something the plan did
      // not name: 20% of the margin against ~47% elapsed → on-track.
      const transactions = [
        createMockTransaction({
          id: 'tx-1',
          kind: 'expense',
          amount: 100,
          budgetLineId: null,
          checkedAt: '2025-06-10T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
      );

      expect(store.paceStatus()).toBe('on-track');
    });

    // The decision this verdict now encodes: the card asks the user to point a
    // prévision "dès qu'elle passe sur ton compte", and doing so on the 2nd
    // used to score the rent's full amount against 3% of elapsed month and turn
    // the hero amber. A pointed prévision is the plan being met, not a rhythm.
    it('should stay calm when a large forecast is pointed early in the month', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({
          id: 'rent',
          kind: 'expense',
          amount: 1500,
          checkedAt: '2025-06-02T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        [],
        new Date('2025-06-02T12:00:00Z'),
      );

      expect(store.realizedExpenses()).toBe(1500);
      expect(store.paceStatus()).toBe('within-plan');
    });

    // Spending inside an envelope is spending the plan already reserved, so it
    // moves the bar and the legend and leaves the verdict alone. Only the part
    // that runs past what the envelope reserved is the plan being exceeded.
    it('should count only the part of an envelope spent beyond its amount', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 2000 }),
        createMockBudgetLine({
          id: 'groceries',
          kind: 'expense',
          amount: 600,
        }),
      ];
      const withinEnvelope = [
        createMockTransaction({
          id: 'tx-1',
          kind: 'expense',
          amount: 600,
          budgetLineId: 'groceries',
          checkedAt: '2025-06-03T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        withinEnvelope,
        new Date('2025-06-03T12:00:00Z'),
      );

      expect(store.paceStatus()).toBe('within-plan');
    });

    it('should return tight when realized spending outruns the elapsed month past its tolerance', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({
          id: 'inc-1',
          kind: 'income',
          amount: 1000,
        }),
        createMockBudgetLine({
          id: 'exp-1',
          kind: 'expense',
          amount: 900,
        }),
      ];
      // The plan leaves 100 free and 900 has gone outside it entirely: the
      // margin is spent nine times over against ~47% elapsed → tight.
      const transactions = [
        createMockTransaction({
          id: 'tx-1',
          kind: 'expense',
          amount: 900,
          budgetLineId: null,
          checkedAt: '2025-06-10T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
      );

      expect(store.paceStatus()).toBe('tight');
    });

    // The band is widest on the first day and closes to 5 on the last, because
    // household outflow is front-loaded: rent, insurance and the subscriptions
    // land in the first days, so against a linear clock one debit outruns the
    // month by definition. A flat 5 points made the card amber for doing the
    // one thing the product needs — recording.
    it('should not call the pace tight for one early-month debit', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 2000 }),
        createMockBudgetLine({ id: 'exp-1', kind: 'expense', amount: 1000 }),
      ];
      // The plan leaves 1'000 free and 200 of it has gone outside any envelope:
      // 20% of the margin against ~7% elapsed, over a flat 5-point band but
      // inside the ~24 points the start of a month is worth.
      const transactions = [
        createMockTransaction({
          id: 'tx-1',
          kind: 'expense',
          amount: 200,
          budgetLineId: null,
          checkedAt: '2025-06-02T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
        new Date('2025-06-03T12:00:00Z'),
      );

      expect(store.paceStatus()).toBe('on-track');
    });

    // A transfer recorded from the page's own FAB carries no budgetLineId, and
    // calculateRealizedSavings skips free transactions on purpose so an
    // unlinked saving cannot contaminate a goal's confirmed total. Only
    // calculateRealizedExpenses sees it, via isOutflowKind — so subtracting
    // goal progress alone left the whole 1'500 in the numerator and the card
    // said "tu dépenses plus vite que le mois ne passe" over money set aside.
    it('should draw no pace verdict from savings recorded as a free transaction', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({ id: 'exp-1', kind: 'expense', amount: 3000 }),
        createMockBudgetLine({ id: 'sav-1', kind: 'saving', amount: 1500 }),
      ];
      const transactions = [
        createMockTransaction({
          id: 'tx-1',
          kind: 'saving',
          amount: 1500,
          budgetLineId: null,
          checkedAt: '2025-06-01T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
        new Date('2025-06-02T12:00:00Z'),
      );

      // The money is out, so it belongs in what has gone out — but the verdict
      // speaks about spending, and money set aside is not money spent.
      expect(store.realizedExpenses()).toBe(1500);
      expect(store.totalSavingsRealized()).toBe(1500);
      expect(store.paceStatus()).toBe('within-plan');
    });

    // The order the reader sees has to be the order of the numbers the reader
    // sees. Sorting on the plan put a nearly-consumed 1'500 envelope rendering
    // "100" above an untouched 600 one rendering "600", and the cap at five then
    // hid rows by a size no longer printed anywhere.
    it('should order the forecasts by what each row still expects', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'rent', kind: 'expense', amount: 1500 }),
        createMockBudgetLine({ id: 'groceries', kind: 'expense', amount: 600 }),
      ];
      const transactions = [
        createMockTransaction({
          id: 'tx-1',
          kind: 'expense',
          amount: 1400,
          budgetLineId: 'rent',
          checkedAt: '2025-06-02T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
      );

      expect(store.uncheckedForecasts().map((line) => line.id)).toEqual([
        'groceries',
        'rent',
      ]);
    });

    // What the user reported: 17 of 18 prévisions pointed, and the card said
    // "Dépensé 554" — the single free transaction — while calling the other
    // 3'947 "engagé", i.e. reserved and not yet spent. Pointing is the gesture
    // that says it happened; it has to move this number.
    it('should count a pointed forecast as spent, not as merely engaged', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({
          id: 'rent',
          kind: 'expense',
          amount: 1200,
          checkedAt: '2025-06-01T00:00:00Z',
        }),
        createMockBudgetLine({
          id: 'savings',
          kind: 'saving',
          amount: 300,
          checkedAt: '2025-06-01T00:00:00Z',
        }),
        createMockBudgetLine({ id: 'groceries', kind: 'expense', amount: 400 }),
      ];
      const transactions = [
        createMockTransaction({
          id: 'tx-free',
          kind: 'expense',
          amount: 54,
          checkedAt: '2025-06-10T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
      );

      // Rent 1200 + savings 300 — everything that lowers what is left — plus
      // the free transaction. The unpointed 400 stays out.
      expect(store.realizedExpenses()).toBe(1554);
    });

    // Savings leave the account, so they count in what has gone out and in the
    // bar. They must not count in a verdict that says "tu dépenses plus vite
    // que le mois ne passe": funding an objective on the 3rd is not spending,
    // and the card turned amber for the one habit the product exists to build.
    it('should not call the pace tight for savings funded early', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({ id: 'exp-1', kind: 'expense', amount: 2000 }),
        createMockBudgetLine({
          id: 'goal',
          kind: 'saving',
          amount: 1500,
          checkedAt: '2025-06-03T00:00:00Z',
        }),
      ];
      // 1500 of savings put aside, 500 spent outside any envelope against the
      // 1500 the plan left free. Only the 500 reaches the verdict; with the
      // savings in the numerator it was 40%.
      const transactions = [
        createMockTransaction({
          id: 'tx-1',
          kind: 'expense',
          amount: 500,
          budgetLineId: null,
          checkedAt: '2025-06-05T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
        new Date('2025-06-05T12:00:00Z'),
      );

      expect(store.realizedExpenses()).toBe(2000);
      expect(store.paceStatus()).toBe('on-track');
    });

    // The savings card summed checked saving lines and never looked at a
    // transaction, so recording the transfer without pointing the line put
    // "Dépensé 500" in the hero legend and "Tu as mis de côté 0 CHF sur 500
    // prévus" three blocks below it, on the same screen.
    it('should credit a recorded transfer to the savings it realizes', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({ id: 'goal', kind: 'saving', amount: 500 }),
      ];
      const transactions = [
        createMockTransaction({
          id: 'tx-transfer',
          kind: 'saving',
          amount: 500,
          budgetLineId: 'goal',
          checkedAt: '2025-06-10T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
      );

      expect(store.totalSavingsRealized()).toBe(500);
      expect(store.realizedExpenses()).toBe(500);
    });

    // The hero's red state means "something went past its envelope", and that
    // is only true when the plan itself fits. A plan already above the ceiling
    // reaches the same deficit without anything having gone wrong, and the card
    // has its own sentence for it.
    it('should separate a plan above the ceiling from spending that went past it', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const overCommitted = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({ id: 'exp-1', kind: 'expense', amount: 3600 }),
        createMockBudgetLine({ id: 'goal', kind: 'saving', amount: 1500 }),
      ];
      const { store } = await setupWithBudgetAndWait(budget, overCommitted, []);

      expect(store.isPlanBeyondAvailable()).toBe(true);

      const affordable = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({ id: 'exp-1', kind: 'expense', amount: 3000 }),
      ];
      const { store: affordableStore } = await setupWithBudgetAndWait(
        budget,
        affordable,
        [],
      );

      expect(affordableStore.isPlanBeyondAvailable()).toBe(false);

      const noisyEquality = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 0.3 }),
        createMockBudgetLine({
          id: 'exp-1',
          kind: 'expense',
          amount: 0.1 + 0.2,
        }),
      ];
      const { store: noisyStore } = await setupWithBudgetAndWait(
        budget,
        noisyEquality,
        [],
      );

      expect(noisyStore.isPlanBeyondAvailable()).toBe(false);

      const oneCentOver = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 1000 }),
        createMockBudgetLine({ id: 'exp-1', kind: 'expense', amount: 1000.01 }),
      ];
      const { store: oneCentOverStore } = await setupWithBudgetAndWait(
        budget,
        oneCentOver,
        [],
      );

      expect(oneCentOverStore.isPlanBeyondAvailable()).toBe(true);
    });

    // "Rien de saisi ce mois" keyed on realized outflow, which counts neither
    // an income transaction nor an expense recorded and not yet pointed.
    it('should count an unpointed transaction as something the user recorded', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({ id: 'exp-1', kind: 'expense', amount: 1000 }),
      ];
      const transactions = [
        createMockTransaction({
          id: 'tx-1',
          kind: 'expense',
          amount: 80,
          budgetLineId: null,
          checkedAt: null,
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
      );

      expect(store.realizedExpenses()).toBe(0);
      expect(store.hasRecordedActivity()).toBe(true);
    });

    // The quick-add form on this page cannot attach a transfer to a line, so
    // every transfer recorded from it moved the amount and the bar and never
    // the count: "0 sur 1 mise de côté" above "500 sur 500 prévus", over a bar
    // at 100%.
    it('should credit an unallocated transfer to the tally beside its amount', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({ id: 'goal', kind: 'saving', amount: 500 }),
      ];
      const transactions = [
        createMockTransaction({
          id: 'tx-transfer',
          kind: 'saving',
          amount: 500,
          budgetLineId: null,
          checkedAt: '2025-06-10T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
      );

      expect(store.totalSavingsRealized()).toBe(500);
      expect(store.savingsCheckedCount()).toBe(1);
      // The money is set aside; the prévision is still not pointed, and the
      // list beside this card still offers it.
      expect(store.areSavingsFullyPointed()).toBe(false);
    });

    it('should not credit a transfer that covers none of the plan', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({ id: 'goal', kind: 'saving', amount: 500 }),
      ];
      const transactions = [
        createMockTransaction({
          id: 'tx-transfer',
          kind: 'saving',
          amount: 200,
          budgetLineId: null,
          checkedAt: '2025-06-10T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
      );

      expect(store.savingsCheckedCount()).toBe(0);
    });

    // The count credits a covered line, which is right for "mise de côté" and
    // wrong for "c'est fait": that line still waits in the list beside it.
    it('should not call the savings pointed when a covered line is unpointed', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({ id: 'inc-1', kind: 'income', amount: 5000 }),
        createMockBudgetLine({ id: 'goal', kind: 'saving', amount: 500 }),
      ];
      const transactions = [
        createMockTransaction({
          id: 'tx-transfer',
          kind: 'saving',
          amount: 500,
          budgetLineId: 'goal',
          checkedAt: '2025-06-10T00:00:00Z',
        }),
      ];
      const { store } = await setupWithBudgetAndWait(
        budget,
        lines,
        transactions,
      );

      expect(store.savingsCheckedCount()).toBe(1);
      expect(store.areSavingsFullyPointed()).toBe(false);
    });

    it('should clamp budgetConsumedPercentage to [0, 100]', async () => {
      const budget = createMockBudget({ rollover: 0 });
      const lines = [
        createMockBudgetLine({
          id: 'inc-1',
          kind: 'income',
          amount: 100,
        }),
        createMockBudgetLine({
          id: 'exp-1',
          kind: 'expense',
          amount: 200,
        }),
      ];
      // consumed = 200/100 = 200% → clamped to 100
      const { store } = await setupWithBudgetAndWait(budget, lines, []);

      expect(store.budgetConsumedPercentage()).toBe(100);
    });

    it('should compute timeElapsedPercentage from period dates', async () => {
      const { store } = await setupWithBudgetAndWait(
        createMockBudget(),
        [],
        [],
      );

      const elapsed = store.timeElapsedPercentage();
      // June 1–30 with current date June 15: ~47-48%
      expect(elapsed).toBeGreaterThan(40);
      expect(elapsed).toBeLessThan(55);
    });

    it('should count today as the day of the period, both ends included', () => {
      const { store } = setup();

      expect(store.elapsedDayOfPeriod()).toBe(15);
    });

    it('should count the day from the pay day, not from the 1st', () => {
      const mocks = createMocks();
      mocks.userSettingsStore.payDayOfMonth.set(27);
      const { store } = setup(mocks);

      // Period runs 27 May – 26 June, so 15 June is its 20th day.
      expect(store.elapsedDayOfPeriod()).toBe(20);
    });
  });

  describe('Empty states', () => {
    it('should handle no budget gracefully', async () => {
      const mocks = createMocks();
      const { store } = setup(mocks);

      TestBed.tick();
      await vi.waitFor(() => {
        expect(store.isBudgetMissing()).toBe(true);
      });

      expect(store.transactions()).toEqual([]);
      expect(store.budgetLines()).toEqual([]);
      expect(store.rolloverAmount()).toBe(0);
      expect(store.totalExpenses()).toBe(0);
      expect(store.remaining()).toBe(0);
    });
  });
});

// ── Section 2: Pay Day Integration ──
describe('DashboardStore - Pay Day Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should compute period as June 2025 with payDay=1', () => {
    const { store } = setup();

    expect(store.currentBudgetPeriod()).toEqual({ month: 6, year: 2025 });
  });

  it('should compute period with payDay=27 (2nd quinzaine)', () => {
    const mocks = createMocks();
    mocks.userSettingsStore.payDayOfMonth.set(27);
    const { store } = setup(mocks);

    // June 15 with payDay=27: day < 27 → previous month → May
    // quinzaine rule: payDay > 15 → +1 month → June 2025
    expect(store.currentBudgetPeriod()).toEqual({ month: 6, year: 2025 });
  });

  it('should compute period with payDay=5 (1st quinzaine)', () => {
    const mocks = createMocks();
    mocks.userSettingsStore.payDayOfMonth.set(5);
    const { store } = setup(mocks);

    // June 15 with payDay=5: day >= 5 → June
    // quinzaine rule: payDay <= 15 → no shift → June 2025
    expect(store.currentBudgetPeriod()).toEqual({ month: 6, year: 2025 });
  });

  it('should fall back to calendar month with payDay=null', () => {
    const mocks = createMocks();
    mocks.userSettingsStore.payDayOfMonth.set(null);
    const { store } = setup(mocks);

    expect(store.currentBudgetPeriod()).toEqual({ month: 6, year: 2025 });
  });

  it('should compute correct periodDates for payDay=1', () => {
    const { store } = setup();

    const dates = store.periodDates();
    expect(dates.startDate.getMonth()).toBe(5); // June (0-indexed)
    expect(dates.startDate.getDate()).toBe(1);
    expect(dates.endDate.getMonth()).toBe(5);
    expect(dates.endDate.getDate()).toBe(30);
  });

  it('should ask for the month of the computed budget period', async () => {
    const mocks = createMocks();
    serveMonth(mocks.budgetApi, {});
    mocks.budgetApi.getAllBudgets$.mockReturnValue(
      of([
        createMockBudget({ id: 'last-year', year: 2024 }),
        createMockBudget({ id: 'may', month: 5 }),
        createMockBudget({ id: 'june' }),
      ]),
    );
    setup(mocks);

    TestBed.tick();

    await vi.waitFor(() => {
      expect(mocks.budgetApi.getBudgetWithDetails$.mock.calls).toEqual([
        ['june'],
      ]);
    });
  });
});

// ── Section 3: Savings ──
describe('DashboardStore - Savings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should compute totalSavingsPlanned from budget lines with kind=saving', async () => {
    const budget = createMockBudget();
    const lines = [
      createMockBudgetLine({
        id: 'sav-1',
        kind: 'saving',
        amount: 500,
      }),
      createMockBudgetLine({
        id: 'sav-2',
        kind: 'saving',
        amount: 300,
      }),
      createMockBudgetLine({
        id: 'exp-1',
        kind: 'expense',
        amount: 200,
      }),
    ];
    const { store } = await setupWithBudgetAndWait(budget, lines, []);

    expect(store.totalSavingsPlanned()).toBe(800);
  });

  it('should compute totalSavingsRealized from checked budget lines with kind=saving', async () => {
    const budget = createMockBudget();
    const lines = [
      createMockBudgetLine({
        id: 'sav-checked-1',
        kind: 'saving',
        amount: 200,
        checkedAt: '2025-06-10T00:00:00Z',
      }),
      createMockBudgetLine({
        id: 'sav-checked-2',
        kind: 'saving',
        amount: 100,
        checkedAt: '2025-06-12T00:00:00Z',
      }),
      createMockBudgetLine({
        id: 'sav-unchecked',
        kind: 'saving',
        amount: 300,
        checkedAt: null,
      }),
      createMockBudgetLine({
        id: 'exp-checked',
        kind: 'expense',
        amount: 500,
        checkedAt: '2025-06-01T00:00:00Z',
      }),
    ];
    const { store } = await setupWithBudgetAndWait(budget, lines, []);

    expect(store.totalSavingsRealized()).toBe(300);
  });

  it('should return 0 for savings when none exist', async () => {
    const budget = createMockBudget();
    const lines = [
      createMockBudgetLine({
        id: 'exp-1',
        kind: 'expense',
        amount: 100,
      }),
    ];
    const { store } = await setupWithBudgetAndWait(budget, lines, []);

    expect(store.totalSavingsPlanned()).toBe(0);
    expect(store.totalSavingsRealized()).toBe(0);
  });

  it('should compute savingsCheckedCount from checked saving lines', async () => {
    const budget = createMockBudget();
    const lines = [
      createMockBudgetLine({
        id: 'sav-1',
        kind: 'saving',
        amount: 200,
        checkedAt: '2025-06-10T00:00:00Z',
      }),
      createMockBudgetLine({
        id: 'sav-2',
        kind: 'saving',
        amount: 100,
        checkedAt: null,
      }),
      createMockBudgetLine({
        id: 'sav-3',
        kind: 'saving',
        amount: 300,
        checkedAt: '2025-06-12T00:00:00Z',
      }),
      createMockBudgetLine({
        id: 'exp-1',
        kind: 'expense',
        amount: 500,
        checkedAt: '2025-06-01T00:00:00Z',
      }),
    ];
    const { store } = await setupWithBudgetAndWait(budget, lines, []);

    expect(store.savingsCheckedCount()).toBe(2);
  });

  it('should compute savingsTotalCount from all saving lines', async () => {
    const budget = createMockBudget();
    const lines = [
      createMockBudgetLine({
        id: 'sav-1',
        kind: 'saving',
        amount: 200,
      }),
      createMockBudgetLine({
        id: 'sav-2',
        kind: 'saving',
        amount: 100,
      }),
      createMockBudgetLine({
        id: 'exp-1',
        kind: 'expense',
        amount: 500,
      }),
    ];
    const { store } = await setupWithBudgetAndWait(budget, lines, []);

    expect(store.savingsTotalCount()).toBe(2);
  });
});

// ── Section 4: History & Upcoming Data ──

async function setupWithHistory(
  historyEntries: {
    id: string;
    month: number;
    year: number;
    totalIncome?: number;
    totalExpenses?: number;
    totalSavings?: number;
  }[],
) {
  const mocks = createMocks();
  mocks.budgetApi.getHistoryData$.mockReturnValue(
    of(
      historyEntries.map((e) => ({
        id: e.id,
        month: e.month,
        year: e.year,
        income: e.totalIncome ?? 0,
        expenses: e.totalExpenses ?? 0,
        savings: e.totalSavings ?? 0,
      })),
    ),
  );
  const result = setup(mocks);

  TestBed.tick();
  await vi.waitFor(() => {
    expect(mocks.budgetApi.getHistoryData$).toHaveBeenCalled();
  });
  TestBed.tick();

  return result;
}

describe('DashboardStore - Checking history', () => {
  it.each([
    [15, ['rent', 'unknown', 'salary']],
    [27, ['rent', 'salary', 'unknown']],
  ])(
    'should prioritize learned checks on period day %i',
    async (day, expected) => {
      const mocks = createMocks();
      serveMonth(mocks.budgetApi, {
        budget: createMockBudget(),
        transactions: [],
        budgetLines: [
          createMockBudgetLine({ id: 'unknown', amount: 1000 }),
          createMockBudgetLine({
            id: 'salary',
            kind: 'income',
            amount: 5000,
          }),
          createMockBudgetLine({ id: 'rent', amount: 10 }),
        ],
        checkingDays: { rent: 5, salary: 25 },
      });
      const { store } = setup(mocks, new Date(2025, 5, day));
      TestBed.tick();
      await vi.waitFor(() =>
        expect(store.uncheckedForecasts().map((l) => l.id)).toEqual(expected),
      );
    },
  );
});

describe('DashboardStore - History Data', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return history data filtered to past and present months only', async () => {
    // FIXED_DATE = June 15 2025, currentBudgetPeriod = { month: 6, year: 2025 }
    // Include past, present, and future months
    const { store } = await setupWithHistory([
      { id: 'h1', month: 4, year: 2025, totalIncome: 4000 },
      { id: 'h2', month: 5, year: 2025, totalIncome: 4500 },
      { id: 'h3', month: 6, year: 2025, totalIncome: 5000 }, // current
      { id: 'h4', month: 7, year: 2025, totalIncome: 5500 }, // future
      { id: 'h5', month: 8, year: 2025, totalIncome: 6000 }, // future
    ]);

    await vi.waitFor(() => {
      const history = store.historyData();
      expect(history.length).toBe(3);
      expect(history.map((h) => h.month)).toEqual([4, 5, 6]);
    });
  });

  it('should return data in chronological ascending order', async () => {
    // Provide data in random order
    const { store } = await setupWithHistory([
      { id: 'h3', month: 6, year: 2025 },
      { id: 'h1', month: 3, year: 2025 },
      { id: 'h2', month: 5, year: 2025 },
      { id: 'h4', month: 4, year: 2025 },
    ]);

    await vi.waitFor(() => {
      const history = store.historyData();
      expect(history.length).toBe(4);
      expect(history.map((h) => h.month)).toEqual([3, 4, 5, 6]);
    });
  });

  it('should limit to 6 months maximum', async () => {
    // Provide 10 past months
    const entries = Array.from({ length: 10 }, (_, i) => ({
      id: `h${i}`,
      month: ((i + 9 - 1) % 12) + 1, // Sept 2024 through June 2025
      year: i < 4 ? 2024 : 2025,
      totalIncome: 1000 * (i + 1),
    }));

    const { store } = await setupWithHistory(entries);

    await vi.waitFor(() => {
      const history = store.historyData();
      expect(history.length).toBe(6);
      // Should be the 6 most recent (Jan–June 2025)
      expect(history[0].month).toBe(1);
      expect(history[0].year).toBe(2025);
      expect(history[5].month).toBe(6);
      expect(history[5].year).toBe(2025);
    });
  });

  it('should return empty array when no history data', async () => {
    const { store } = await setupWithHistory([]);

    await vi.waitFor(() => {
      expect(store.historyData()).toEqual([]);
    });
  });

  it('should exclude savings from the expenses drawn beside them', async () => {
    const { store } = await setupWithHistory([
      {
        id: 'h1',
        month: 6,
        year: 2025,
        totalIncome: 5000,
        totalExpenses: 4000, // savings included, as the API sends it
        totalSavings: 1000,
      },
    ]);

    await vi.waitFor(() => {
      expect(store.historyData()[0].expenses).toBe(3000);
      expect(store.historyData()[0].savings).toBe(1000);
    });
  });
});

describe('DashboardStore - First transaction activation', () => {
  async function setupActivation(options: {
    transactions?: Transaction[];
    isAccountAwaiting: boolean;
  }) {
    const mocks = createMocks();
    mocks.firstTransactionTracker.isAwaitingFirstTransaction.set(
      options.isAccountAwaiting,
    );
    serveMonth(mocks.budgetApi, {
      budget: createMockBudget(),
      transactions: options.transactions ?? [],
      budgetLines: [],
    });
    const result = setup(mocks);
    TestBed.tick();
    await vi.waitFor(() => {
      expect(result.store.budget()?.id).toBe('budget-1');
    });
    return result;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should ask the server whether the account has recorded anything', () => {
    const { firstTransactionTracker } = setup();

    expect(firstTransactionTracker.load).toHaveBeenCalled();
  });

  it('should await a first transaction while the account holds none', async () => {
    const { store } = await setupActivation({ isAccountAwaiting: true });

    expect(store.isAwaitingFirstTransaction()).toBe(true);
  });

  it('should not await once the month holds a transaction', async () => {
    const { store } = await setupActivation({
      transactions: [createMockTransaction({})],
      isAccountAwaiting: true,
    });

    expect(store.isAwaitingFirstTransaction()).toBe(false);
  });

  it('should not await for an account that has recorded before', async () => {
    const { store } = await setupActivation({ isAccountAwaiting: false });

    expect(store.isAwaitingFirstTransaction()).toBe(false);
  });

  it('should not await without a budget to record into', async () => {
    const mocks = createMocks();
    mocks.firstTransactionTracker.isAwaitingFirstTransaction.set(true);
    const { store } = setup(mocks);
    TestBed.tick();
    await vi.waitFor(() => {
      expect(store.isBudgetMissing()).toBe(true);
    });

    expect(store.isAwaitingFirstTransaction()).toBe(false);
  });
});

describe('DashboardStore - Upcoming Budgets Data', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should generate exactly 12 forecast entries starting from next month', async () => {
    // currentBudgetPeriod = { month: 6, year: 2025 }, so next month = July 2025
    const { store } = await setupWithHistory([]);

    await vi.waitFor(() => {
      const upcoming = store.upcomingBudgetsData();
      expect(upcoming.length).toBe(12);
      expect(upcoming[0]).toEqual(
        expect.objectContaining({ month: 7, year: 2025 }),
      );
      expect(upcoming[11]).toEqual(
        expect.objectContaining({ month: 6, year: 2026 }),
      );
    });
  });

  it('should still fill twelve months when the history request fails', async () => {
    const mocks = createMocks();
    mocks.budgetApi.getHistoryData$.mockReturnValue(
      throwError(() => new Error('history unreachable')),
    );
    const { store } = setup(mocks);

    TestBed.tick();
    await vi.waitFor(() => {
      expect(store.historyError()).toBeDefined();
    });

    // The list is a calendar, not a result set: it is generated from the
    // current period and stays full whatever came back. So its length can
    // never tell a caller whether the fetch worked, and the "Mois prochain"
    // block has to ask historyError() first — behind a length test, its error
    // state is unreachable and a dead request renders as "no budget yet".
    expect(store.upcomingBudgetsData().length).toBe(12);
    expect(store.upcomingBudgetsData()[0].hasBudget).toBe(false);
  });

  it('should name a refused dashboard request instead of blaming the connection', async () => {
    const mocks = createMocks();
    const refusal = new ApiError(
      'Unauthorized',
      API_ERROR_CODES.AUTH_UNAUTHORIZED,
      401,
      undefined,
    );
    refuseMonth(mocks.budgetApi, refusal);
    const { store } = setup(mocks);

    TestBed.tick();
    await vi.waitFor(() => {
      expect(store.error()).toBeDefined();
    });

    const localizer = TestBed.inject(ApiErrorLocalizer);
    const connectionCopy = TestBed.inject(TranslocoService).translate(
      'currentMonth.loadErrorMessage',
    );
    expect(store.loadErrorMessage()).toBe(localizer.localizeApiError(refusal));
    expect(store.loadErrorMessage()).not.toBe(connectionCopy);
  });

  it('should keep the connection wording when the request never reached the server', async () => {
    const mocks = createMocks();
    refuseMonth(mocks.budgetApi, new Error('Network request failed'));
    const { store } = setup(mocks);

    TestBed.tick();
    await vi.waitFor(() => {
      expect(store.error()).toBeDefined();
    });

    expect(store.loadErrorMessage()).toBe(
      TestBed.inject(TranslocoService).translate(
        'currentMonth.loadErrorMessage',
      ),
    );
  });

  it('should keep a day of the period left on its last morning', async () => {
    // June 2025, payday 1, so the period runs 1–30. Both bounds are inclusive
    // midnights: subtracting them gives 29 days for a 30-day month, and the
    // month read as fully elapsed while a whole day was still to come.
    const { store } = setup(createMocks(), new Date(2025, 5, 30));

    expect(store.timeElapsedPercentage()).toBeLessThan(100);
    expect(store.timeElapsedPercentage()).toBeGreaterThan(90);
  });

  it('should not fetch a budget period guessed before the payday is known', async () => {
    const mocks = createMocks();
    serveMonth(mocks.budgetApi, {});
    mocks.userSettingsStore.settings = signal<unknown>(undefined);
    mocks.userSettingsStore.payDayOfMonth = signal<number | null>(null);
    mocks.userSettingsStore.isLoading = signal(true);
    const { store } = setup(mocks);

    TestBed.tick();
    await vi.waitFor(() => expect(store.isLoading()).toBe(true));
    expect(mocks.budgetApi.getAllBudgets$).not.toHaveBeenCalled();

    mocks.userSettingsStore.settings.set({ payDayOfMonth: 27 });
    mocks.userSettingsStore.payDayOfMonth.set(27);
    mocks.userSettingsStore.isLoading.set(false);
    TestBed.tick();
    await vi.waitFor(() =>
      expect(mocks.budgetApi.getBudgetWithDetails$.mock.calls).toEqual([
        ['budget-1'],
      ]),
    );
    expect(mocks.budgetApi.getAllBudgets$).toHaveBeenCalledOnce();
  });

  // The gate used to ask whether the settings request was still running, and
  // that request reports `isInitialLoading` — which goes false the moment it
  // FAILS. A settings failure therefore left the pay day null with nothing
  // saying so, the period fell back to the calendar month, and on 28 January
  // with a payday of 27 the page fetched, cached and titled January while the
  // user was in February. No spinner, no warning, last period's figures.
  it('should not guess the period when the settings request failed', async () => {
    const mocks = createMocks();
    mocks.userSettingsStore.settings = signal<unknown>(undefined);
    mocks.userSettingsStore.payDayOfMonth = signal<number | null>(null);
    mocks.userSettingsStore.isLoading = signal(false);
    mocks.userSettingsStore.error = signal<unknown>(new Error('settings down'));
    const { store } = setup(mocks);

    TestBed.tick();
    await vi.waitFor(() => expect(store.error()).toBeTruthy());
    expect(mocks.budgetApi.getAllBudgets$).not.toHaveBeenCalled();
  });

  it('should retry the settings when the page asks for a refresh', async () => {
    const { store, userSettingsStore } = await setupWithBudgetAndWait();

    store.refreshData();

    expect(userSettingsStore.reload).toHaveBeenCalled();
  });

  it('should re-read the clock when the data is refreshed', async () => {
    const mocks = createMocks();
    let now = new Date(2025, 5, 15);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        DashboardStore,
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: BudgetApi, useValue: mocks.budgetApi },
        { provide: TransactionApi, useValue: mocks.transactionApi },
        { provide: UserSettingsStore, useValue: mocks.userSettingsStore },
        { provide: Logger, useValue: mocks.logger },
        { provide: PostHogService, useValue: mocks.postHogService },
        {
          provide: FirstTransactionTracker,
          useValue: mocks.firstTransactionTracker,
        },
        { provide: DASHBOARD_NOW, useValue: () => now },
      ],
    });
    const store = TestBed.inject(DashboardStore);

    expect(store.currentBudgetPeriod()).toEqual({ month: 6, year: 2025 });

    // The tab was left open across the payday boundary. Reloading the resource
    // with the same stale parameters refetched the month the page had already
    // outlived.
    now = new Date(2025, 6, 2);
    store.refreshData();

    expect(store.currentBudgetPeriod()).toEqual({ month: 7, year: 2025 });
  });

  it('should map history data when matching month/year found', async () => {
    const { store } = await setupWithHistory([
      {
        id: 'h1',
        month: 7,
        year: 2025,
        totalIncome: 5000,
        totalExpenses: 3000,
        totalSavings: 500,
      },
      {
        id: 'h2',
        month: 9,
        year: 2025,
        totalIncome: 5500,
        totalExpenses: 3200,
        totalSavings: 600,
      },
    ]);

    await vi.waitFor(() => {
      const upcoming = store.upcomingBudgetsData();
      // July 2025 (index 0) should have budget data
      expect(upcoming[0]).toEqual({
        month: 7,
        year: 2025,
        hasBudget: true,
        income: 5000,
        expenses: 3000,
        savings: 500,
      });
      // September 2025 (index 2) should have budget data
      expect(upcoming[2]).toEqual({
        month: 9,
        year: 2025,
        hasBudget: true,
        income: 5500,
        expenses: 3200,
        savings: 600,
      });
    });
  });

  it('should return null financials when no matching history month', async () => {
    const { store } = await setupWithHistory([]);

    await vi.waitFor(() => {
      const upcoming = store.upcomingBudgetsData();
      expect(upcoming[0]).toEqual({
        month: 7,
        year: 2025,
        hasBudget: false,
        income: null,
        expenses: null,
        savings: null,
      });
    });
  });

  it('should handle year rollover correctly', async () => {
    // Set payDay to cause December period
    const mocks = createMocks();
    // Use a date in December
    const decemberDate = new Date(2025, 11, 15); // December 15, 2025
    mocks.budgetApi.getHistoryData$.mockReturnValue(of([]));

    const { store } = setup(mocks, decemberDate);

    TestBed.tick();
    await vi.waitFor(() => {
      expect(mocks.budgetApi.getHistoryData$).toHaveBeenCalled();
    });
    TestBed.tick();

    await vi.waitFor(() => {
      const upcoming = store.upcomingBudgetsData();
      expect(upcoming.length).toBe(12);
      // December period → first forecast is January next year
      expect(upcoming[0]).toEqual(
        expect.objectContaining({ month: 1, year: 2026 }),
      );
      expect(upcoming[11]).toEqual(
        expect.objectContaining({ month: 12, year: 2026 }),
      );
    });
  });
});

describe('DashboardStore - Previous month recap', () => {
  async function setupRecap(
    history: {
      id: string;
      month: number;
      year: number;
      income: number;
      expenses: number;
    }[],
    budget = createMockBudget({ rollover: 300 }),
    now: Date = FIXED_DATE,
  ) {
    const mocks = createMocks();
    mocks.budgetApi.getHistoryData$.mockReturnValue(
      of(history.map((h) => ({ ...h, savings: 0 }))),
    );
    serveMonth(mocks.budgetApi, {
      budget,
      transactions: [],
      budgetLines: [
        createMockBudgetLine({ id: 'inc', kind: 'income', amount: 5000 }),
      ],
    });
    const result = setup(mocks, now);
    TestBed.tick();
    await vi.waitFor(() => {
      expect(result.store.budget()?.id).toBe(budget.id);
      expect(mocks.budgetApi.getHistoryData$).toHaveBeenCalled();
    });
    TestBed.tick();
    return result;
  }

  it('should report what the closed month left and where the new one starts', async () => {
    const { store } = await setupRecap([
      { id: 'may', month: 5, year: 2025, income: 5000, expenses: 4700 },
      { id: 'june', month: 6, year: 2025, income: 5000, expenses: 1200 },
    ]);

    await vi.waitFor(() => {
      expect(store.previousMonthRecap()).toEqual({
        budgetId: 'may',
        month: 5,
        year: 2025,
        income: 5000,
        expenses: 4700,
        endingBalance: 300,
        outcome: 'saved',
        carriedOver: 300,
        startingAvailable: 5300,
      });
    });
  });

  it.each([
    [4900, 'overspent'],
    [4799.6, 'balanced'],
    [4800.4, 'balanced'],
    [4799.5, 'saved'],
    [4800.5, 'overspent'],
  ] as const)(
    'should read %d of expenses against 4800 of income as %s',
    async (expenses, outcome) => {
      const { store } = await setupRecap([
        { id: 'may', month: 5, year: 2025, income: 4800, expenses },
      ]);

      await vi.waitFor(() => {
        expect(store.previousMonthRecap()?.outcome).toBe(outcome);
      });
    },
  );

  it('should cross the year boundary in January', async () => {
    const { store } = await setupRecap(
      [{ id: 'dec', month: 12, year: 2024, income: 100, expenses: 50 }],
      createMockBudget({ month: 1, year: 2025 }),
      new Date(2025, 0, 15),
    );

    await vi.waitFor(() => {
      expect(store.previousMonthRecap()?.budgetId).toBe('dec');
    });
  });

  it('should have nothing to recap on the first month', async () => {
    const { store } = await setupRecap([
      { id: 'june', month: 6, year: 2025, income: 5000, expenses: 1200 },
    ]);

    await vi.waitFor(() => {
      expect(store.historyData().length).toBe(1);
    });
    expect(store.previousMonthRecap()).toBeNull();
  });
});
