import { computed, inject, LOCALE_ID, signal } from '@angular/core';
import { dateFnsLocaleFor } from '@core/locale';
import { UserSettingsStore } from '@core/user-settings';
import { formatDate } from 'date-fns';
import { addMonths, type BudgetPeriod, formatMonth } from 'pulpe-shared';
import {
  defaultSpreadEnd,
  enumerateMonths,
  MAX_SPREAD_MONTHS,
  monthKey,
  monthSpan,
  parseMonthKey,
} from './spread.utils';

/**
 * The months a « Lisser » dialog spreads over. The range and the months taken
 * out of it are kept apart, so that a dialog can tell an end before the start
 * from a range where every month was removed.
 */
export function injectSpreadMonths(firstMonth: BudgetPeriod) {
  const locale = inject(LOCALE_ID);
  const settings = inject(UserSettingsStore);
  const dateFnsLocale = computed(() =>
    dateFnsLocaleFor(settings.locale(), settings.currency()),
  );
  const start = signal(firstMonth);
  const end = signal(defaultSpreadEnd(firstMonth));
  const removedKeys = signal<ReadonlySet<string>>(new Set());
  const range = computed(() => enumerateMonths(start(), end()));

  return {
    startKey: computed(() => monthKey(start())),
    endKey: computed(() => monthKey(end())),
    setStart: (key: string) => start.set(parseMonthKey(key)),
    setEnd: (key: string) => end.set(parseMonthKey(key)),
    /** Below 1 when the end precedes the start. */
    span: computed(() => monthSpan(start(), end())),
    options: computed(() =>
      enumerateMonths(
        firstMonth,
        addMonths(firstMonth, MAX_SPREAD_MONTHS - 1),
      ).map((month) => ({
        key: monthKey(month),
        label: formatMonth(month, locale),
      })),
    ),
    chips: computed(() =>
      range().map((month) => ({
        key: monthKey(month),
        label: formatDate(new Date(month.year, month.month - 1, 1), 'MMM yy', {
          locale: dateFnsLocale(),
        }),
        isSelected: !removedKeys().has(monthKey(month)),
      })),
    ),
    toggle: (key: string) =>
      removedKeys.update((keys) => {
        const next = new Set(keys);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    selected: computed(() =>
      range().filter((month) => !removedKeys().has(monthKey(month))),
    ),
  };
}
