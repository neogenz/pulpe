import { formatNumber } from '@angular/common';
import {
  hasCents,
  nameStartsWithVowel,
  type AssetBudgetImpact,
} from 'pulpe-shared';

export interface BudgetImpactMessageOptions {
  /** `true` when the movements leave the budget, `false` when they come back. */
  leaving: boolean;
  /** Set when the account is the default one and is about to lose that role. */
  defaultAccountName?: string;
  translate: (key: string, params?: Record<string, unknown>) => string;
  /** Language of the month names. */
  locale: string;
  /** Format of the amounts, the currency's `numberLocale`. */
  numberLocale: string;
}

/** The sentences of the announcement, from the server's figures. */
export function budgetImpactMessage(
  impact: AssetBudgetImpact,
  options: BudgetImpactMessageOptions,
): string {
  const { leaving, defaultAccountName, translate, locale, numberLocale } =
    options;
  const { movementCount, firstMonth, lastMonth, currentMonth, available } =
    impact;
  const monthName = (month: number) =>
    new Intl.DateTimeFormat(locale, { month: 'long' }).format(
      new Date(2000, month - 1, 1),
    );
  const named = (period: { month: number; year: number }) =>
    period.year === currentMonth.year
      ? monthName(period.month)
      : `${monthName(period.month)} ${period.year}`;
  // French elides « de » before a vowel; the other catalogs repeat the plain key
  // under the `Elided` keys, so a vowel-start month still reads a valid key.
  const key = (base: string, month: string) =>
    `netWorth.impact.${base}${nameStartsWithVowel(month) ? 'Elided' : ''}`;
  const t = (base: string, month: string, params: Record<string, unknown>) =>
    translate(key(base, month), { month, ...params });
  const amount = (value: number) =>
    formatNumber(value, numberLocale, hasCents(value) ? '1.2-2' : '1.0-0');

  // Without a budget this month, only the count is announced.
  let months = '';
  if (available && firstMonth && lastMonth) {
    const first = named(firstMonth);
    const last = named(lastMonth);
    months =
      first === last
        ? t('only', first, {})
        : translate('netWorth.impact.range', {
            from: t('from', first, {}),
            to: last,
          });
    months = ` ${months}`;
  }

  const countKey = `${leaving ? 'leaving' : 'returning'}${movementCount === 1 ? 'One' : ''}`;
  const sentences = [
    translate(`netWorth.impact.${countKey}`, { count: movementCount, months }),
  ];
  if (available) {
    const month = monthName(currentMonth.month);
    sentences.push(
      available.before === available.after
        ? t('same', month, {})
        : t('moves', month, {
            before: amount(available.before),
            after: amount(available.after),
          }),
    );
  }
  if (defaultAccountName) {
    sentences.push(
      `${translate('netWorth.form.defaultLost', { name: defaultAccountName })}.`,
    );
  }
  return sentences.join(' ');
}
