import {
  CURRENCY_METADATA,
  hasCents,
  type SupportedCurrency,
} from "pulpe-shared";

import { areAmountsHidden } from "./amount-visibility";

/**
 * What every amount reads as while the user has them hidden. Applied here
 * rather than at the call sites: there are thirty of them, and one that forgot
 * would be the only one leaking a salary over someone's shoulder.
 */
const MASK = "•••";

/**
 * Swiss grouping is the typographic apostrophe. Forced rather than trusted to
 * the runtime: Android ships its own ICU, older builds group `de-CH` with an
 * ASCII quote or a space, and a wrong separator is a wrong-looking amount on
 * every screen.
 *
 * This is why the numbers are formatted here rather than through
 * `getCurrencyFormatter` — it appends the symbol itself, leaving nothing to
 * normalize but a string that already contains a space of its own.
 */
const SWISS_GROUPING_SEPARATOR = "’";
/** ASCII quote plus every space ICU has been seen to group with. */
const FOREIGN_GROUPING_SEPARATORS = /['\u0020\u00A0\u202F\u2009]/g;

const FULL_DIGITS = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
const WHOLE_DIGITS = { minimumFractionDigits: 0, maximumFractionDigits: 0 };

const HALF_CENTIME = 0.005;

const formatters = new Map<string, Intl.NumberFormat>();

/**
 * `1’960 CHF` / `1’960.50 CHF` — the centimes only when the amount has some,
 * both then, never one: a whole amount carries no `.00` noise, and no total is
 * rounded to the unit over centimes it really has. Every displayed amount, like
 * `formatAppCurrency` on the web.
 */
export function formatCurrency(
  value: number,
  currency: SupportedCurrency,
): string {
  if (areAmountsHidden()) return MASK;
  return formatSampleCurrency(value, currency);
}

/** `formatCurrency` that « Masquer les montants » leaves be: for the sample figures of a guide, which are not the user's data. */
export function formatSampleCurrency(
  value: number,
  currency: SupportedCurrency,
): string {
  return withSymbol(
    format(value, currency, hasCents(value) ? FULL_DIGITS : WHOLE_DIGITS),
    currency,
  );
}

/** `1’960.50` — `formatCurrency` without its symbol, for a hero that sets it apart. */
export function formatAmount(
  value: number,
  currency: SupportedCurrency,
): string {
  if (areAmountsHidden()) return MASK;
  return format(value, currency, hasCents(value) ? FULL_DIGITS : WHOLE_DIGITS);
}

/**
 * `+1’960.50 CHF` — carries a `+` only when the value is positive: a negative
 * one already reads as one, and a `+` on money you simply have would read as a
 * variation.
 */
export function formatSignedCurrency(
  value: number,
  currency: SupportedCurrency,
): string {
  // No sign while masked: `+•••` still says the month went up.
  if (areAmountsHidden()) return MASK;
  return withSign(value, formatCurrency(value, currency));
}

/** `+1’960.50`: `formatSignedCurrency` without its symbol, for a line under a figure that carries it. */
export function formatSignedAmount(
  value: number,
  currency: SupportedCurrency,
): string {
  return withSign(value, formatAmount(value, currency));
}

function format(
  value: number,
  currency: SupportedCurrency,
  digits: Intl.NumberFormatOptions,
): string {
  // Float sums leave residues such as 0.3 - 0.1 - 0.2 = -2.8e-17, which Intl
  // prints "-0"; iOS's Decimal reads 0. Only what is zero to the centime: a
  // real -0.40 deficit keeps its sign.
  const shown = Math.abs(value) < HALF_CENTIME ? 0 : value;
  // Intl writes a hyphen; the boards, the web and iOS write a true minus.
  const formatted = formatterFor(currency, digits)
    .format(shown)
    .replace("-", "−");
  return currency === "CHF"
    ? formatted.replace(FOREIGN_GROUPING_SEPARATORS, SWISS_GROUPING_SEPARATOR)
    : formatted;
}

/** A `+` before what grew, never before an amount that prints as zero. */
function withSign(value: number, formatted: string): string {
  return value > 0 && /[1-9]/.test(formatted) ? `+${formatted}` : formatted;
}

function withSymbol(amount: string, currency: SupportedCurrency): string {
  return `${amount} ${CURRENCY_METADATA[currency].symbol}`;
}

function formatterFor(
  currency: SupportedCurrency,
  digits: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const key = `${currency}_${digits.maximumFractionDigits}`;
  let formatter = formatters.get(key);
  if (formatter === undefined) {
    formatter = new Intl.NumberFormat(
      CURRENCY_METADATA[currency].numberLocale,
      digits,
    );
    formatters.set(key, formatter);
  }
  return formatter;
}
