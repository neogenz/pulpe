import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  provideHttpClientTesting,
  HttpTestingController,
} from '@angular/common/http/testing';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { BudgetDetailsStore } from './budget-details-store';
import { TransactionImportApi } from '../transaction-import/transaction-import-api';
import { BudgetApi } from '@core/budget/budget-api';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import {
  createMockBudgetLine,
  createMockBudgetDetails,
  createMockTransaction,
} from '../../../../testing/mock-factories';

const mockBudgetId = 'budget-search-test';

const mockBudgetDetails = createMockBudgetDetails({
  budget: { id: mockBudgetId },
  budgetLines: [
    createMockBudgetLine({
      id: 'line-loyer',
      budgetId: mockBudgetId,
      name: 'Loyer',
      amount: 1500,
      kind: 'expense',
      recurrence: 'fixed',
      checkedAt: null,
    }),
    createMockBudgetLine({
      id: 'line-salaire',
      budgetId: mockBudgetId,
      name: 'Salaire',
      amount: 5000,
      kind: 'income',
      recurrence: 'fixed',
      checkedAt: null,
    }),
    createMockBudgetLine({
      id: 'line-courses',
      budgetId: mockBudgetId,
      name: 'Courses alimentaires',
      amount: 400,
      kind: 'expense',
      recurrence: 'fixed',
      checkedAt: null,
    }),
    createMockBudgetLine({
      id: 'line-epargne',
      budgetId: mockBudgetId,
      name: 'Épargne mensuelle',
      amount: 1500,
      kind: 'saving',
      recurrence: 'fixed',
      checkedAt: '2024-01-15T10:00:00Z',
    }),
  ],
  transactions: [
    createMockTransaction({
      id: 'tx-allocated',
      budgetId: mockBudgetId,
      budgetLineId: 'line-loyer',
      name: 'Virement propriétaire',
      amount: 1500,
      kind: 'expense',
    }),
    createMockTransaction({
      id: 'tx-allocated-courses',
      budgetId: mockBudgetId,
      budgetLineId: 'line-courses',
      name: 'Migros',
      amount: 87,
      kind: 'expense',
    }),
    createMockTransaction({
      id: 'tx-free',
      budgetId: mockBudgetId,
      budgetLineId: null,
      name: 'Achat imprévu',
      amount: 75,
      kind: 'expense',
      checkedAt: null,
    }),
    createMockTransaction({
      id: 'tx-free-checked',
      budgetId: mockBudgetId,
      budgetLineId: null,
      name: 'Cadeau anniversaire',
      amount: 150,
      kind: 'expense',
      checkedAt: '2024-01-15T10:00:00Z',
    }),
  ],
});

describe('BudgetDetailsStore - Search Filtering', () => {
  let store: BudgetDetailsStore;
  let httpMock: HttpTestingController;

  const waitForResourceStable = async (timeout = 1000): Promise<void> => {
    const startTime = Date.now();
    while (Date.now() - startTime < timeout) {
      if (!store.isInitialLoading()) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        if (!store.isInitialLoading()) return;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Resource did not stabilize within ${timeout}ms`);
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        BudgetDetailsStore,
        TransactionImportApi,
        {
          provide: BudgetApi,
          useValue: {
            getBudgetWithDetails$: vi
              .fn()
              .mockReturnValue(of(mockBudgetDetails)),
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
          useValue: {
            currency: signal('CHF'),
            payDayOfMonth: signal(1),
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

    store = TestBed.inject(BudgetDetailsStore);
    httpMock = TestBed.inject(HttpTestingController);

    store.setBudgetId(mockBudgetId);
    TestBed.tick();
    await waitForResourceStable();

    // Disable unchecked filter so search tests run in isolation
    store.setIsShowingOnlyUnchecked(false);
  });

  afterEach(() => {
    httpMock?.verify();
  });

  const ALL_LINES = [
    'Loyer',
    'Salaire',
    'Courses alimentaires',
    'Épargne mensuelle',
  ];
  const ALL_MOVEMENTS = [
    'tx-allocated',
    'tx-allocated-courses',
    'tx-free',
    'tx-free-checked',
  ];

  it.each([
    ['part of a name', 'cours', ['Courses alimentaires']],
    ['a name in capitals', 'SALAIRE', ['Salaire']],
    ['a name without its accents', 'epargne', ['Épargne mensuelle']],
    ['a whole amount', '400', ['Courses alimentaires']],
    ['part of an amount', '150', ['Loyer', 'Épargne mensuelle']],
    ['the name of one of its movements', 'proprietaire', ['Loyer']],
    ['the amount of one of its movements', '87', ['Courses alimentaires']],
    ['nothing', 'zzzznotfound', []],
  ])('lists the forecasts matched by %s', (_, search, names) => {
    store.setSearchText(search);

    expect(store.filteredBudgetLines().map((line) => line.name)).toEqual(names);
  });

  it.each([
    ['its forecast', 'Loyer', ['tx-allocated']],
    ['another forecast', 'Salaire', []],
    ['its name without the accents', 'imprevu', ['tx-free']],
    ['its amount', '150', ['tx-allocated', 'tx-free-checked']],
    ['nothing', 'zzzznotfound', []],
  ])('lists the movements when the search matches %s', (_, search, ids) => {
    store.setSearchText(search);

    expect(store.filteredTransactions().map((tx) => tx.id)).toEqual(ids);
  });

  it('gives the whole month back once the search is emptied', () => {
    store.setSearchText('zzzznotfound');
    expect(store.filteredBudgetLines()).toEqual([]);

    store.setSearchText('');

    expect(store.filteredBudgetLines().map((line) => line.name)).toEqual(
      ALL_LINES,
    );
    expect(store.filteredTransactions().map((tx) => tx.id)).toEqual(
      ALL_MOVEMENTS,
    );
  });

  describe('Search + checked filter interaction', () => {
    it('applies both checked and search filters together', () => {
      store.setIsShowingOnlyUnchecked(true);
      store.setSearchText('150');

      const results = store.filteredBudgetLines();
      // "Épargne mensuelle" (1500, checked) should be excluded by unchecked filter
      // "Loyer" (1500, unchecked) should match
      expect(results.every((l) => l.checkedAt === null)).toBe(true);
      expect(results.map((l) => l.name)).toContain('Loyer');
      expect(results.map((l) => l.name)).not.toContain('Épargne mensuelle');
    });

    it('hides a fully realized goal withdrawal but keeps a partial one to realize', async () => {
      const fullLine = createMockBudgetLine({
        id: 'withdrawal-full',
        budgetId: mockBudgetId,
        name: 'Retrait réalisé',
        amount: 500,
        kind: 'income',
        recurrence: 'one_off',
        checkedAt: null,
        sourceSavingsGoalId: 'goal-1',
        sourceSavingsGoalName: 'Voyage',
      });
      const partialLine = createMockBudgetLine({
        id: 'withdrawal-partial',
        budgetId: mockBudgetId,
        name: 'Retrait partiel',
        amount: 500,
        kind: 'income',
        recurrence: 'one_off',
        checkedAt: null,
        sourceSavingsGoalId: 'goal-1',
        sourceSavingsGoalName: 'Voyage',
      });
      const response = createMockBudgetDetails({
        budget: { id: mockBudgetId },
        budgetLines: [fullLine, partialLine],
        transactions: [
          createMockTransaction({
            id: 'real-full',
            budgetId: mockBudgetId,
            budgetLineId: fullLine.id,
            name: fullLine.name,
            amount: 500,
            kind: 'income',
            checkedAt: '2024-01-15T10:00:00Z',
          }),
          createMockTransaction({
            id: 'real-partial',
            budgetId: mockBudgetId,
            budgetLineId: partialLine.id,
            name: partialLine.name,
            amount: 200,
            kind: 'income',
            checkedAt: '2024-01-15T10:00:00Z',
          }),
        ],
      });
      vi.mocked(
        TestBed.inject(BudgetApi).getBudgetWithDetails$,
      ).mockReturnValue(of(response));

      store.reloadBudgetDetails();
      TestBed.tick();
      await waitForResourceStable();
      store.setIsShowingOnlyUnchecked(true);

      expect(store.filteredBudgetLines().map((line) => line.id)).toEqual([
        partialLine.id,
      ]);
      expect(store.checkedItemsCount()).toBe(3);
      expect(store.totalItemsCount()).toBe(4);
    });
  });

  describe('section expansion', () => {
    it('remembers a folded category until it is reopened', () => {
      store.setSectionExpanded('Dépenses', false);
      expect(store.collapsedSections().has('Dépenses')).toBe(true);

      store.setSectionExpanded('Dépenses', true);
      expect(store.collapsedSections().has('Dépenses')).toBe(false);
    });
  });
});
