import { formatNumber } from '@angular/common';
import { Pipe, type PipeTransform } from '@angular/core';

import { hasCents, type SupportedCurrency } from 'pulpe-shared';

import { CURRENCY_CONFIG } from './currency-config';

/**
 * Formats a monetary value as `<number> <symbol>` with the symbol in suffix
 * position — `1’234.56 CHF` / `1 234,56 €`. The number uses the currency's
 * `numberLocale` (CHF → `de-CH` apostrophe grouping, EUR → `fr-FR`), and the
 * symbol is always appended so the layout matches the split-typography hero,
 * the `getCurrencyFormatter` helper, and the iOS app. `de-CH` is formatted via
 * Angular's bundled CLDR data, so the apostrophe (U+2019) is stable across
 * environments (unlike native `Intl`, whose ICU varies by platform).
 *
 * Cents appear only when the amount has some, all or nothing: `12`, `12.50`,
 * never `12.00` nor `12.5`. No caller can fix another precision (see
 * webapp-currency-formatting.md).
 */
@Pipe({
  name: 'appCurrency',
})
export class AppCurrencyPipe implements PipeTransform {
  transform(
    value: number | string | null | undefined,
    currency: SupportedCurrency,
  ): string | null {
    if (value == null || value === '') return null;
    const amount = typeof value === 'string' ? Number(value) : value;
    if (Number.isNaN(amount)) return null;
    return formatAppCurrency(amount, currency);
  }
}

/** The pipe's output for code that builds a string (charts, snackbars). */
export function formatAppCurrency(
  amount: number,
  currency: SupportedCurrency,
): string {
  const { numberLocale, symbol } = CURRENCY_CONFIG[currency];
  const digits = hasCents(amount) ? '1.2-2' : '1.0-0';
  return `${formatNumber(amount, numberLocale, digits)} ${symbol}`;
}
