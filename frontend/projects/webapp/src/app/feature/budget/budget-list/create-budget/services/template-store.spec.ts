import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { of, switchMap } from 'rxjs';
import { type TemplateLine } from 'pulpe-shared';
import { TemplateStore } from './template-store';
import { BudgetApi } from '@core/budget/budget-api';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { Logger } from '@core/logging/logger';
import { MoneyCache } from '@core/cache/money-cache';

describe('TemplateStore', () => {
  let store: TemplateStore;
  let budgetApiMock: Partial<BudgetApi>;
  let budgetTemplatesApiMock: Partial<BudgetTemplatesApi>;

  const mockTemplates = [
    {
      id: 'template1',
      userId: 'user1',
      name: 'Standard Month',
      description: 'Default template',
      isDefault: true,
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
    },
    {
      id: 'template2',
      userId: 'user1',
      name: 'Vacation Month',
      description: 'Template for vacation',
      isDefault: false,
      createdAt: '2024-01-02T00:00:00Z',
      updatedAt: '2024-01-02T00:00:00Z',
    },
  ];

  const mockTemplateLines: TemplateLine[] = [
    {
      id: 'line1',
      templateId: 'template1',
      savingsGoalId: null,
      assetId: null,
      kind: 'income',
      name: 'Salary',
      description: 'Monthly salary',
      amount: 5000,
      recurrence: 'fixed',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
    },
    {
      id: 'line2',
      templateId: 'template1',
      savingsGoalId: null,
      assetId: null,
      kind: 'expense',
      name: 'Rent',
      description: 'Monthly rent',
      amount: 1500,
      recurrence: 'fixed',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
    },
  ];

  beforeEach(() => {
    budgetApiMock = {
      createBudget$: vi.fn().mockReturnValue(
        of({
          budget: { id: 'new-budget', month: 3, year: 2026 },
          message: 'Budget créé',
        }),
      ),
      generateBudgets$: vi.fn().mockReturnValue(
        of({
          success: true,
          data: { budgets: [], skippedMonths: [{ month: 2, year: 2026 }] },
        }),
      ),
    };

    budgetTemplatesApiMock = {
      getAll$: vi
        .fn()
        .mockReturnValue(of({ data: mockTemplates, success: true })),
      getTemplateTransactions$: vi
        .fn()
        .mockReturnValue(of({ data: mockTemplateLines, success: true })),
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        TemplateStore,
        { provide: BudgetApi, useValue: budgetApiMock },
        { provide: BudgetTemplatesApi, useValue: budgetTemplatesApiMock },
        {
          provide: Logger,
          useValue: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
        },
      ],
    });

    store = TestBed.inject(TemplateStore);
  });

  function cacheMonthsAndUsage(): () => boolean {
    const cache = TestBed.inject(MoneyCache);
    const keys = [
      ['budget', 'list'],
      ['templates', 'usage', 'template1'],
    ];
    for (const key of keys) cache.set(key, {});
    return () => keys.every((key) => !cache.get(key)?.fresh);
  }

  it('should create', () => {
    expect(store).toBeTruthy();
  });

  describe('template selection', () => {
    it('should select a template', () => {
      store.selectTemplate('template1');
      expect(store.selectedTemplateId()).toBe('template1');
    });

    it('should clear selection', () => {
      store.selectTemplate('template1');
      store.clearSelection();
      expect(store.selectedTemplateId()).toBeNull();
    });

    it('should auto-select default template once templates are loaded', async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.selectedTemplateId()).toBe('template1');
    });

    it('should auto-select newest template if no default', async () => {
      const templatesWithoutDefault = mockTemplates.map((t) => ({
        ...t,
        isDefault: false,
      }));
      budgetTemplatesApiMock.getAll$ = vi
        .fn()
        .mockReturnValue(of({ data: templatesWithoutDefault, success: true }));

      store = TestBed.inject(TemplateStore);

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.selectedTemplateId()).toBe('template2');
    });

    it('should allow manual selection override', () => {
      store.selectTemplate('template2');
      expect(store.selectedTemplateId()).toBe('template2');
    });
  });

  describe('template lines loading', () => {
    it('should load and cache template lines', async () => {
      const lines = await store.loadTemplateLines('template1');

      expect(lines).toEqual(mockTemplateLines);
      expect(
        budgetTemplatesApiMock.getTemplateTransactions$,
      ).toHaveBeenCalledWith('template1');
      expect(
        TestBed.inject(MoneyCache).get(['templates', 'lines', 'template1']),
      ).toEqual({ data: mockTemplateLines, fresh: true });
    });

    it('should return cached lines without API call', async () => {
      TestBed.inject(MoneyCache).set(
        ['templates', 'lines', 'template1'],
        mockTemplateLines,
      );

      const lines = await store.loadTemplateLines('template1');

      expect(lines).toEqual(mockTemplateLines);
      expect(
        budgetTemplatesApiMock.getTemplateTransactions$,
      ).not.toHaveBeenCalled();
    });

    it('should ask again for lines a write has aged', async () => {
      const cache = TestBed.inject(MoneyCache);
      cache.set(['templates', 'lines', 'template1'], []);
      cache.written();

      expect(await store.loadTemplateLines('template1')).toEqual(
        mockTemplateLines,
      );
    });
  });

  describe('template totals loading', () => {
    it('should load totals for multiple templates', async () => {
      await store.loadTemplateTotals(['template1', 'template2']);

      expect(
        budgetTemplatesApiMock.getTemplateTransactions$,
      ).toHaveBeenCalledTimes(2);
      expect(store.templateTotalsMap()['template1']).toBeDefined();
      expect(store.templateTotalsMap()['template2']).toBeDefined();
    });

    it('should skip already loaded templates', async () => {
      await store.loadTemplateTotals(['template1']);
      vi.clearAllMocks();

      await store.loadTemplateTotals(['template1', 'template2']);

      expect(
        budgetTemplatesApiMock.getTemplateTransactions$,
      ).toHaveBeenCalledTimes(1);
      expect(
        budgetTemplatesApiMock.getTemplateTransactions$,
      ).toHaveBeenCalledWith('template2');
    });
  });

  describe('budget creation', () => {
    it('should create a budget and age the months and the usage of its template', async () => {
      const areAged = cacheMonthsAndUsage();
      const budgetData = {
        month: 3,
        year: 2026,
        description: 'Test',
        templateId: 'template1',
      };

      const result = await store.createBudget(budgetData);

      expect(result).toBeDefined();
      expect(budgetApiMock.createBudget$).toHaveBeenCalledWith(budgetData);
      expect(areAged()).toBe(true);
    });

    it('should return undefined on error', async () => {
      const areAged = cacheMonthsAndUsage();
      budgetApiMock.createBudget$ = vi.fn().mockReturnValue(
        of(null).pipe(
          switchMap(() => {
            throw new Error('API error');
          }),
        ),
      );

      const result = await store.createBudget({
        month: 3,
        year: 2026,
        description: '',
        templateId: 'template1',
      });

      expect(result).toBeUndefined();
      expect(store.createBudgetError()).toBeDefined();
      expect(areAged()).toBe(false);
    });
  });

  describe('budget planning', () => {
    it('should generate budgets and age the months and the usage of their template', async () => {
      const areAged = cacheMonthsAndUsage();
      const data = {
        startMonth: 1,
        startYear: 2026,
        count: 12,
        templateId: '00000000-0000-4000-8000-000000000001',
      };

      const result = await store.generateBudgets(data);

      expect(result?.data.skippedMonths).toHaveLength(1);
      expect(budgetApiMock.generateBudgets$).toHaveBeenCalledWith(data);
      expect(areAged()).toBe(true);
    });
  });

  describe('computed values', () => {
    it('should compute selected template', async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      store.selectTemplate('template1');
      const selected = store.selectedTemplate();

      expect(selected).toEqual(mockTemplates[0]);
    });

    it('should return null when no template selected', () => {
      const selected = store.selectedTemplate();
      expect(selected).toBeNull();
    });

    it('should compute sorted templates with default first', async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      const sorted = store.sortedTemplates();

      expect(sorted[0].isDefault).toBe(true);
      expect(sorted[0].id).toBe('template1');
    });
  });
});
