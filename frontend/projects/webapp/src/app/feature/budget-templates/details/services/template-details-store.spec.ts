import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { of } from 'rxjs';
import type { SavingsGoal } from 'pulpe-shared';
import { TemplateDetailsStore } from './template-details-store';
import { type BudgetTemplateDetailViewModel } from './template-details-store';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { MoneyCache } from '@core/cache/money-cache';

describe('TemplateDetailsStore', () => {
  let store: TemplateDetailsStore;
  let mockApi: Partial<BudgetTemplatesApi>;
  let mockSavingsGoalApi: Partial<SavingsGoalApi>;

  const mockTemplate = {
    id: 'template-1',
    name: 'Template 1',
    description: 'Test template',
    isDefault: true,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };

  const mockTransactions = [
    {
      id: 'line-1',
      templateId: 'template-1',
      savingsGoalId: null,
      assetId: null,
      name: 'Salary',
      amount: 3000,
      kind: 'income' as const,
      recurrence: 'fixed' as const,
      description: '',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    },
  ];

  const mockDetailViewModel: BudgetTemplateDetailViewModel = {
    template: mockTemplate,
    transactions: mockTransactions,
    separatedAccounts: [],
  };

  const mockGoals: SavingsGoal[] = [
    {
      id: 'goal-1',
      userId: 'user-1',
      name: 'Vacances',
      startDate: null,
      targetAmount: 3000,
      targetDate: '2027-08-01',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as SavingsGoal,
  ];

  beforeEach(() => {
    mockApi = {
      getById$: vi
        .fn()
        .mockReturnValue(of({ data: mockTemplate, success: true })),
      getTemplateTransactions$: vi.fn().mockReturnValue(
        of({
          data: mockTransactions,
          separatedAccounts: [],
          success: true,
        }),
      ),
    };
    mockSavingsGoalApi = {
      getAll$: vi.fn().mockReturnValue(
        of({
          data: mockGoals,
          success: true,
        }),
      ),
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        TemplateDetailsStore,
        { provide: BudgetTemplatesApi, useValue: mockApi },
        { provide: SavingsGoalApi, useValue: mockSavingsGoalApi },
      ],
    });

    store = TestBed.inject(TemplateDetailsStore);
  });

  describe('initializeTemplateId', () => {
    it('should trigger resource loading when template ID is set', async () => {
      store.initializeTemplateId('template-1');

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(mockApi.getById$).toHaveBeenCalledWith('template-1');
      expect(mockApi.getTemplateTransactions$).toHaveBeenCalledWith(
        'template-1',
      );
    });
  });

  describe('reloadTemplateDetails', () => {
    it('should call reload on the resource', async () => {
      store.initializeTemplateId('template-1');
      await new Promise((resolve) => setTimeout(resolve, 100));

      (mockApi.getById$ as ReturnType<typeof vi.fn>).mockClear();
      store.reloadTemplateDetails();
    });
  });

  describe('templateDetails', () => {
    it('should return null when no data is loaded', () => {
      expect(store.templateDetails()).toBeNull();
    });

    it('should return detail view model after loading', async () => {
      store.initializeTemplateId('template-1');
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.templateDetails()).toEqual(mockDetailViewModel);
    });
  });

  describe('isLoading', () => {
    it('should delegate to resource isInitialLoading', () => {
      expect(store.isLoading()).toBe(false);
    });
  });

  describe('hasValue', () => {
    it('should return false when no data loaded', () => {
      expect(store.hasValue()).toBe(false);
    });

    it('should return true after data is loaded', async () => {
      store.initializeTemplateId('template-1');
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.hasValue()).toBe(true);
    });
  });

  describe('template', () => {
    it('should return null when no details loaded', () => {
      expect(store.template()).toBeNull();
    });

    it('should extract template from templateDetails', async () => {
      store.initializeTemplateId('template-1');
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.template()).toEqual(mockTemplate);
    });
  });

  describe('templateLines', () => {
    it('should return empty array when no details loaded', () => {
      expect(store.templateLines()).toEqual([]);
    });

    it('should extract transactions from templateDetails', async () => {
      store.initializeTemplateId('template-1');
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.templateLines()).toEqual(mockTransactions);
    });
  });

  describe('separatedAccounts', () => {
    it('keeps the sections out of the budget totals', async () => {
      const section = {
        accountId: 'chantier',
        accountName: 'Chantier Dupont',
        lines: [
          {
            ...mockTransactions[0],
            id: 'sep-1',
            amount: 9000,
            accountId: 'chantier',
          },
        ],
      };
      (
        mockApi.getTemplateTransactions$ as ReturnType<typeof vi.fn>
      ).mockReturnValue(
        of({
          data: mockTransactions,
          separatedAccounts: [section],
          success: true,
        }),
      );
      store.initializeTemplateId('template-1');
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.separatedAccounts()).toEqual([section]);
      expect(store.totals().income).toBe(3000);
    });
  });

  describe('savingsGoalNameById', () => {
    it('loads the shared list once on a cold cache and maps names by id', async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(mockSavingsGoalApi.getAll$).toHaveBeenCalledOnce();
      expect(store.savingsGoalNameById()).toEqual(
        new Map([['goal-1', 'Vacances']]),
      );
    });

    it('does not request goals again when the shared cache is warm', async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      (mockSavingsGoalApi.getAll$ as ReturnType<typeof vi.fn>).mockClear();

      const warmStore = TestBed.runInInjectionContext(
        () => new TemplateDetailsStore(),
      );
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(mockSavingsGoalApi.getAll$).not.toHaveBeenCalled();
      expect(warmStore.savingsGoalNameById().get('goal-1')).toBe('Vacances');
    });

    it('reacts to a cached rename without an extra request', async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(mockSavingsGoalApi.getAll$).toHaveBeenCalledOnce();

      TestBed.inject(MoneyCache).set(
        ['savings-goals', 'list'],
        [{ ...mockGoals[0], name: 'Voyage au Japon' }],
      );
      await Promise.resolve();

      expect(store.savingsGoalNameById().get('goal-1')).toBe('Voyage au Japon');
      expect(mockSavingsGoalApi.getAll$).toHaveBeenCalledOnce();
    });
  });
});
