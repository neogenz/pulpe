import type { SupportedCurrency } from '../schemas.js';
import { CURRENCY_METADATA } from './currency.js';
import { hasCents, toCents } from './money.js';

/** Forced because browsers and phones ship different data for the same locale. */
const GROUP_SEPARATORS: Record<SupportedCurrency, string> = {
  CHF: '’',
  EUR: '\u202f',
};

const formatters = new Map<string, Intl.NumberFormat>();

function formatterFor(
  currency: SupportedCurrency,
  digits: number,
): Intl.NumberFormat {
  const key = `${currency}_${digits}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(
      CURRENCY_METADATA[currency].numberLocale,
      {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      },
    );
    formatters.set(key, formatter);
  }
  return formatter;
}

/**
 * The number of an amount without its unit, `1’234` or `1’234.50`: cents only
 * when it has some, then both. The one place a precision is chosen.
 */
export function formatAmountNumber(
  value: number,
  currency: SupportedCurrency,
): string {
  // `Intl` writes « -0 » for what a float sum such as 0.3 - 0.1 - 0.2 leaves.
  const shown = toCents(Math.abs(value)) === 0 ? 0 : value;
  return formatterFor(currency, hasCents(shown) ? 2 : 0)
    .format(shown)
    .replace(/['’\s]/g, GROUP_SEPARATORS[currency]);
}

/**
 * `formatAmountNumber` and its unit: `1’234.50 CHF`, `1 234,50 €`. A text for a
 * screen reader takes the ISO code, because `€` is sometimes not spoken.
 */
export function formatAmount(
  value: number,
  currency: SupportedCurrency,
  unit: 'symbol' | 'code' = 'symbol',
): string {
  const suffix =
    unit === 'code' ? currency : CURRENCY_METADATA[currency].symbol;
  return `${formatAmountNumber(value, currency)} ${suffix}`;
}
