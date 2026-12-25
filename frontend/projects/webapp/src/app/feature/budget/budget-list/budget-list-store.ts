import {
  InjectionToken,
  Service,
  computed,
  inject,
  linkedSignal,
  LOCALE_ID,
  signal,
} from '@angular/core';
import { BudgetApi, injectBudgetListResource } from '@core/budget';
import { UserSettingsStore } from '@core/user-settings';
import {
  type BudgetExportResponse,
  getBudgetPeriodForDate,
  periodFromIndex,
  periodIndex,
} from 'pulpe-shared';
import { firstValueFrom } from 'rxjs';
import { buildCalendarYears } from './budget-list-mapper/budget-list.mapper';

const MAX_FUTURE_MONTHS_TO_SEARCH = 36;

/** Outlives the store, so the year tab is still there after a visit to another section. */
const LAST_SELECTED_YEAR = new InjectionToken('LastSelectedYear', {
  factory: () => signal<number | null>(null),
});

@Service({ autoProvided: false })
export class BudgetListStore {
  readonly #budgetApi = inject(BudgetApi);
  readonly #userSettingsStore = inject(UserSettingsStore);
  readonly #locale = inject(LOCALE_ID);
  readonly #lastSelectedYear = inject(LAST_SELECTED_YEAR);

  readonly budgets = injectBudgetListResource();

  readonly #plannedYears = computed(() => {
    const years = this.budgets.value()?.map((budget) => budget.year);
    return [...new Set(years)].toSorted((a, b) => a - b);
  });

  readonly calendarYears = computed(() =>
    buildCalendarYears(
      this.budgets.value() ?? [],
      new Date().getFullYear(),
      this.#userSettingsStore.payDayOfMonth(),
      this.#locale,
    ),
  );

  readonly currentDate = computed(() => {
    const payDay = this.#userSettingsStore.payDayOfMonth();
    return getBudgetPeriodForDate(new Date(), payDay);
  });

  readonly selectedYear = linkedSignal<number[], number | null>({
    source: this.#plannedYears,
    computation: (years, previous) => {
      const year =
        previous?.value ?? this.#lastSelectedYear() ?? new Date().getFullYear();
      return years.includes(year) ? year : (years[0] ?? null);
    },
  });

  readonly selectedYearIndex = computed(() => {
    const selectedYear = this.selectedYear();
    const index = this.calendarYears().findIndex(
      ({ year }) => year === selectedYear,
    );
    return Math.max(0, index);
  });

  /**
   * The first month without a budget, from today's calendar month: not from the
   * pay-day period, which is what `currentDate` gives. Today's month again when
   * the whole search range is taken.
   */
  readonly nextAvailableMonth = computed(() => {
    const now = new Date();
    const first = periodIndex({
      month: now.getMonth() + 1,
      year: now.getFullYear(),
    });
    const taken = new Set(this.budgets.value()?.map(periodIndex));
    const free = Array.from(
      { length: MAX_FUTURE_MONTHS_TO_SEARCH },
      (_, i) => first + i,
    ).find((index) => !taken.has(index));
    return periodFromIndex(free ?? first);
  });

  refreshData(): void {
    if (!this.budgets.isLoading()) {
      this.budgets.reload();
    }
  }

  setSelectedYear(year: number): void {
    this.selectedYear.set(year);
    this.#lastSelectedYear.set(year);
  }

  async exportAllBudgets(): Promise<BudgetExportResponse> {
    return firstValueFrom(this.#budgetApi.exportAllBudgets$());
  }
}
