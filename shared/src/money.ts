export const CENTS_PER_UNIT = 100;

export function toCents(amount: number): number {
  return Math.round(amount * CENTS_PER_UNIT);
}

export function toUnits(cents: number): number {
  return cents === 0 ? 0 : cents / CENTS_PER_UNIT;
}

/** Returns `left - right`, quantized to the nearest cent. */
export function moneyDifference(left: number, right: number): number {
  return toUnits(toCents(left) - toCents(right));
}

/**
 * Whether `value` still carries cents once rounded to the cent: `1960.5` does,
 * `1960` and `1960.004` do not. Picks between 0 and 2 decimals for an adaptive
 * amount, which never shows one.
 */
export function hasCents(value: number): boolean {
  return toCents(Math.abs(value)) % CENTS_PER_UNIT !== 0;
}

/**
 * Rounds up to the cent without float drift: `Math.ceil(1.1 * 100)` is 111
 * because `1.1 * 100` is 110.00000000000001. Snapping to four decimals first
 * discards that noise but keeps any real fraction of a cent.
 */
export function roundUpToCentime(amount: number): number {
  return Math.ceil(Math.round(amount * 1e4) / 100) / 100;
}
