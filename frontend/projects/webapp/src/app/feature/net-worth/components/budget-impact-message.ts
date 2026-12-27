import { inject, LOCALE_ID } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import {
  type AssetBudgetImpact,
  type BudgetPeriod,
  formatAmountNumber,
  formatMonth,
  nameStartsWithVowel,
} from 'pulpe-shared';
import { UserSettingsStore } from '@core/user-settings';

interface BudgetImpactOptions {
  /** `true` when the movements leave the budget, `false` when they come back. */
  leaving: boolean;
  /** Set when the account is the default one and is about to lose that role. */
  defaultAccountName?: string;
}

/** The sentences of the announcement, from the server's figures. */
export function injectBudgetImpactMessage(): (
  impact: AssetBudgetImpact,
  options: BudgetImpactOptions,
) => string {
  const transloco = inject(TranslocoService);
  const settings = inject(UserSettingsStore);
  const locale = inject(LOCALE_ID);
  const translate = (key: string, params: Record<string, unknown>) =>
    transloco.translate(key, params);

  return (impact, { leaving, defaultAccountName }) => {
    const { movementCount, firstMonth, lastMonth, currentMonth, available } =
      impact;
    const named = (period: BudgetPeriod) =>
      formatMonth(
        period,
        locale,
        period.year === currentMonth.year ? 'long' : 'long-year',
      );
    // French elides « de » before a vowel; the other catalogs repeat the plain key
    // under the `Elided` keys, so a vowel-start month still reads a valid key.
    const key = (base: string, month: string) =>
      `netWorth.impact.${base}${nameStartsWithVowel(month) ? 'Elided' : ''}`;
    const t = (base: string, month: string, params: Record<string, unknown>) =>
      translate(key(base, month), { month, ...params });
    const amount = (value: number) =>
      formatAmountNumber(value, settings.currency());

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
      translate(`netWorth.impact.${countKey}`, {
        count: movementCount,
        months,
      }),
    ];
    if (available) {
      const month = formatMonth(currentMonth, locale, 'long');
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
  };
}
