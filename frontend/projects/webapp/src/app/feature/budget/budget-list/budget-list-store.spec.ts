import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { periodFromIndex, periodIndex } from 'pulpe-shared';
import { BudgetListStore } from './budget-list-store';
import { BudgetApi } from '@core/budget/budget-api';
import { UserSettingsStore } from '@core/user-settings';
import { createMockBudget } from '@app/testing/mock-factories';
import { settled } from '@app/testing/settled';

const mockUserSettingsStore = {
  payDayOfMonth: signal<number | null>(25),
};

describe('BudgetListStore', () => {
  let store: BudgetListStore;
  let budgetApiMock: Partial<BudgetApi>;

  beforeEach(() => {
    mockUserSettingsStore.payDayOfMonth.set(25);

    budgetApiMock = {
      getAllBudgets$: vi.fn().mockReturnValue(of([])),
      exportAllBudgets$: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        BudgetListStore,
        { provide: BudgetApi, useValue: budgetApiMock },
        { provide: UserSettingsStore, useValue: mockUserSettingsStore },
      ],
    });

    store = TestBed.inject(BudgetListStore);
  });

  describe('currentDate', () => {
    afterEach(() => vi.useRealTimers());

    it('should react to payday changes using the canonical budget period', () => {
      vi.setSystemTime(new Date(2026, 7, 4, 12));
      mockUserSettingsStore.payDayOfMonth.set(5);
      expect(store.currentDate()).toEqual({ month: 7, year: 2026 });

      mockUserSettingsStore.payDayOfMonth.set(1);
      expect(store.currentDate()).toEqual({ month: 8, year: 2026 });
    });
  });

  describe('nextAvailableMonth', () => {
    const AUGUST_2026 = { month: 8, year: 2026 };
    const months = (count: number) =>
      Array.from({ length: count }, (_, i) => i);

    beforeEach(() => {
      // With a pay day of 25, this day already belongs to September.
      vi.setSystemTime(new Date(2026, 7, 28, 12));
    });
    afterEach(() => vi.useRealTimers());

    it.each([
      ['no budget: the calendar month', [], AUGUST_2026],
      ['this month taken: the next one', [0], { month: 9, year: 2026 }],
      ['a gap: the month left out', [0, 2], { month: 9, year: 2026 }],
      ['up to December: January', months(5), { month: 1, year: 2027 }],
      ['two years: July of the next', months(11), { month: 7, year: 2027 }],
      ['the 36 months searched all taken: this month', months(36), AUGUST_2026],
    ])('%s', async (_, takenFromAugust, expected) => {
      const budgets = takenFromAugust.map((offset) =>
        createMockBudget(periodFromIndex(periodIndex(AUGUST_2026) + offset)),
      );
      budgetApiMock.getAllBudgets$ = vi.fn().mockReturnValue(of(budgets));

      store.budgets.reload();
      await settled();

      expect(store.budgets.value()).toEqual(budgets);
      expect(store.nextAvailableMonth()).toEqual(expected);
    });
  });

  describe('selectedYear', () => {
    const thisYear = new Date().getFullYear();

    it('should default to current year when it exists in planned years', async () => {
      budgetApiMock.getAllBudgets$ = vi
        .fn()
        .mockReturnValue(
          of([
            createMockBudget({ year: thisYear, month: 1, id: 'b1' }),
            createMockBudget({ year: thisYear - 1, month: 6, id: 'b2' }),
          ]),
        );
      store.budgets.reload();

      await vi.waitFor(() => {
        expect(store.selectedYear()).toBe(thisYear);
      });
    });

    it('should fall back to first year when current year is not planned', async () => {
      budgetApiMock.getAllBudgets$ = vi
        .fn()
        .mockReturnValue(
          of([
            createMockBudget({ year: 2020, month: 1, id: 'b1' }),
            createMockBudget({ year: 2021, month: 6, id: 'b2' }),
          ]),
        );
      store.budgets.reload();

      await vi.waitFor(() => {
        expect(store.selectedYear()).toBe(2020);
      });
      expect(store.calendarYears()[store.selectedYearIndex()].year).toBe(2020);
    });

    it('should be null, on the first year shown, when no budgets exist', async () => {
      await settled();

      expect(store.budgets.value()).toEqual([]);
      expect(store.selectedYear()).toBeNull();
      expect(store.selectedYearIndex()).toBe(0);
    });
  });

  describe('setSelectedYear', () => {
    it('should update the selected year', async () => {
      const thisYear = new Date().getFullYear();
      budgetApiMock.getAllBudgets$ = vi
        .fn()
        .mockReturnValue(
          of([
            createMockBudget({ year: thisYear, month: 1, id: 'b1' }),
            createMockBudget({ year: thisYear - 1, month: 6, id: 'b2' }),
          ]),
        );
      store.budgets.reload();

      await vi.waitFor(() => {
        expect(store.selectedYear()).toBe(thisYear);
      });

      expect(store.selectedYearIndex()).toBe(1);

      store.setSelectedYear(thisYear - 1);
      expect(store.selectedYear()).toBe(thisYear - 1);
      expect(store.selectedYearIndex()).toBe(0);

      // Leaving the section destroys the store; coming back creates a new one.
      const nextVisit = TestBed.runInInjectionContext(
        () => new BudgetListStore(),
      );
      await vi.waitFor(() => {
        expect(nextVisit.selectedYear()).toBe(thisYear - 1);
      });
    });
  });

  describe('refreshData', () => {
    it('should refresh budget data from API', async () => {
      await vi.waitFor(() => {
        expect(store.budgets.value()).toEqual([]);
      });

      budgetApiMock.getAllBudgets$ = vi
        .fn()
        .mockReturnValue(
          of([createMockBudget({ year: 2025, month: 1, id: 'b1' })]),
        );

      store.refreshData();

      await vi.waitFor(() => {
        expect(store.budgets.value()).toHaveLength(1);
      });
    });
  });

  describe('exportAllBudgets', () => {
    it('should delegate to BudgetApi and return export data', async () => {
      const mockExport = { data: [], success: true as const };
      budgetApiMock.exportAllBudgets$ = vi.fn().mockReturnValue(of(mockExport));

      const result = await store.exportAllBudgets();

      expect(result).toEqual(mockExport);
      expect(budgetApiMock.exportAllBudgets$).toHaveBeenCalled();
    });
  });
});
