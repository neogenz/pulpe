import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BudgetApi } from '@core/budget/budget-api';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { Logger } from '@core/logging/logger';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import { createMockDataCache } from '@core/testing';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import {
  createMockBudgetDetailsResponse,
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import { TransactionImportApi } from '../transaction-import/transaction-import-api';
import { BudgetDetailsStore } from './budget-details-store';

const BUDGET = 'budget-novembre';
const DUPONT = '00000000-0000-4000-8000-000000000d01';
const COMPTE = '00000000-0000-4000-8000-000000000b01';

// The ticket's data set: a Salaire of 6 000 on the budget side; on Chantier
// Dupont a Menuisier 5 000 and an Acompte 10 000 (checked), a Carreleur 3 000
// not checked.
const salaire = createMockBudgetLine({
  id: 'salaire',
  budgetId: BUDGET,
  name: 'Salaire',
  amount: 6000,
  kind: 'income',
  accountId: COMPTE,
});
const carreleur = createMockBudgetLine({
  id: 'carreleur',
  budgetId: BUDGET,
  name: 'Carreleur',
  amount: 3000,
  kind: 'expense',
  accountId: DUPONT,
});
const menuisier = createMockTransaction({
  id: 'menuisier',
  budgetId: BUDGET,
  budgetLineId: null,
  name: 'Menuisier',
  amount: 5000,
  kind: 'expense',
  accountId: DUPONT,
  checkedAt: '2026-11-12T09:00:00.000Z',
});
const acompte = createMockTransaction({
  id: 'acompte',
  budgetId: BUDGET,
  budgetLineId: null,
  name: 'Acompte Dupont',
  amount: 10000,
  kind: 'income',
  accountId: DUPONT,
  checkedAt: '2026-11-12T09:00:00.000Z',
});

const response = createMockBudgetDetailsResponse({
  budget: { id: BUDGET },
  budgetLines: [salaire],
  transactions: [],
  separatedAccounts: [
    {
      accountId: DUPONT,
      accountName: 'Chantier Dupont',
      budgetLines: [carreleur],
      transactions: [menuisier, acompte],
    },
  ],
});

describe('BudgetDetailsStore - separated accounts', () => {
  let store: BudgetDetailsStore;
  const toggleBudgetLineCheck$ = vi.fn();
  const deleteBudgetLine$ = vi.fn();

  async function createStore(budgetResponse = response) {
    TestBed.resetTestingModule();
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
            getBudgetWithDetails$: vi.fn().mockReturnValue(of(budgetResponse)),
            getAllBudgets$: vi.fn().mockReturnValue(of([])),
            toggleBudgetLineCheck$,
            deleteBudgetLine$,
            cache: createMockDataCache(),
          },
        },
        {
          provide: SavingsGoalApi,
          useValue: {
            getAll$: vi.fn().mockReturnValue(of({ success: true, data: [] })),
            cache: createMockDataCache(),
          },
        },
        { provide: Logger, useValue: { error: vi.fn() } },
        {
          provide: UserSettingsStore,
          useValue: { currency: signal('CHF'), payDayOfMonth: signal(1) },
        },
        {
          provide: ApplicationConfiguration,
          useValue: { backendApiUrl: vi.fn().mockReturnValue('http://x/api') },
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
    store.setBudgetId(BUDGET);
    TestBed.tick();
    await vi.waitFor(() => expect(store.budgetDetails()).not.toBeNull());
    store.setIsShowingOnlyUnchecked(false);
  }

  beforeEach(async () => {
    toggleBudgetLineCheck$.mockReset();
    deleteBudgetLine$.mockReset();
    await createStore();
  });

  it('CA11: a section totals its movements, a prévision counting its amount', () => {
    const [section] = store.separatedSections();
    expect(section.accountName).toBe('Chantier Dupont');
    expect(section.income).toBe(10000);
    expect(section.expenses).toBe(8000);
  });

  it('CA8, CA9: the budget figures ignore the section', () => {
    expect(store.financialTotals().remaining).toBe(6000);
    expect(store.filteredBudgetLines().map((line) => line.id)).toEqual([
      'salaire',
    ]);
    expect(store.filteredTransactions()).toEqual([]);
  });

  it('CA30: the count to check includes the movements of the sections', async () => {
    // Salaire and Carreleur are unchecked, Menuisier and Acompte checked.
    expect(store.totalItemsCount()).toBe(4);
    expect(store.checkedItemsCount()).toBe(2);

    toggleBudgetLineCheck$.mockReturnValue(
      of({ data: { ...carreleur, checkedAt: '2026-11-12T10:00:00.000Z' } }),
    );
    await store.toggleCheck('carreleur');

    expect(store.checkedItemsCount()).toBe(3);
  });

  it('applies the search to a section and drops it when nothing matches', () => {
    store.setSearchText('menuisier');
    const [section] = store.separatedSections();
    expect(section.transactions.map((tx) => tx.id)).toEqual(['menuisier']);
    expect(section.budgetLines).toEqual([]);
    // the totals still describe the whole month
    expect(section.expenses).toBe(8000);

    store.setSearchText('zzz');
    expect(store.separatedSections()).toEqual([]);
  });

  it('keeps a just-pointed line listed in the unchecked filter, then drops it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      store.setIsShowingOnlyUnchecked(true);
      toggleBudgetLineCheck$.mockReturnValue(
        of({ data: { ...salaire, checkedAt: '2026-11-12T10:00:00.000Z' } }),
      );

      await store.toggleCheck('salaire');

      expect(store.filteredBudgetLines().map((l) => l.id)).toEqual(['salaire']);

      vi.advanceTimersByTime(600);

      expect(store.filteredBudgetLines()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('CA11: checking a line of a section works from the section', async () => {
    toggleBudgetLineCheck$.mockReturnValue(
      of({ data: { ...carreleur, checkedAt: '2026-11-12T10:00:00.000Z' } }),
    );

    const outcome = await store.toggleCheck('carreleur');

    expect(outcome.status).toBe('applied');
    expect(
      store.budgetDetails()?.separatedAccounts[0].budgetLines[0].checkedAt,
    ).toBe('2026-11-12T10:00:00.000Z');
    expect(store.financialTotals().remaining).toBe(6000);
  });

  it('CA29: deleting a separated prévision keeps its freed real on the account', async () => {
    const real = createMockTransaction({
      id: 'carreleur-real',
      budgetId: BUDGET,
      budgetLineId: 'carreleur',
      name: 'Acompte carreleur',
      amount: 1000,
      kind: 'expense',
      accountId: null,
    });
    await createStore(
      createMockBudgetDetailsResponse({
        budget: { id: BUDGET },
        budgetLines: [salaire],
        transactions: [],
        separatedAccounts: [
          {
            accountId: DUPONT,
            accountName: 'Chantier Dupont',
            budgetLines: [carreleur],
            transactions: [real],
          },
        ],
      }),
    );
    const server$ = new Subject<void>();
    deleteBudgetLine$.mockReturnValue(server$);

    const deletion = store.deleteBudgetLine('carreleur');

    expect(store.financialTotals().remaining).toBe(6000);
    expect(store.budgetDetails()?.transactions).toEqual([]);
    expect(
      store.budgetDetails()?.separatedAccounts[0].transactions[0],
    ).toMatchObject({ id: 'carreleur-real', budgetLineId: null });

    server$.next();
    server$.complete();
    await deletion;
    expect(store.financialTotals().remaining).toBe(6000);
  });

  it('adds free movements to what is left, and leaves allocated ones to their envelope', async () => {
    const movement = (
      id: string,
      kind: 'income' | 'expense' | 'saving',
      amount: number,
      budgetLineId: string | null = null,
    ) =>
      createMockTransaction({
        id,
        budgetId: BUDGET,
        budgetLineId,
        kind,
        amount,
      });
    const courses = createMockBudgetLine({
      id: 'courses',
      budgetId: BUDGET,
      amount: 500,
      kind: 'expense',
    });

    await createStore(
      createMockBudgetDetailsResponse({
        budget: { id: BUDGET },
        budgetLines: [salaire, courses],
        transactions: [
          movement('gift', 'income', 200),
          movement('snack', 'expense', 50),
          movement('pot', 'saving', 30),
          movement('groceries', 'expense', 100, 'courses'),
        ],
      }),
    );

    // 6000 - 500 planned, then +200 - 50 - 30 free; the 100 fits in its envelope.
    expect(store.financialTotals().remaining).toBe(5620);
  });

  it('counts a Salaire received above its prévision at what was received', async () => {
    await createStore(
      createMockBudgetDetailsResponse({
        budget: { id: BUDGET },
        budgetLines: [salaire],
        transactions: [
          createMockTransaction({
            id: 'salaire-recu',
            budgetId: BUDGET,
            budgetLineId: 'salaire',
            name: 'Salaire',
            amount: 6200,
            kind: 'income',
            accountId: COMPTE,
          }),
        ],
        separatedAccounts: [],
      }),
    );

    expect(store.financialTotals()).toMatchObject({
      income: 6200,
      remaining: 6200,
    });
  });
});
