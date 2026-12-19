/**
 * Reads an amount out of what a numeric keyboard produced. Both separators are
 * accepted because the keyboard offers whichever one the device locale uses,
 * and a half-typed "12," is not yet a number — it reads as 12 until the
 * decimals arrive.
 */
export function parseAmount(input: string): number | null {
  const normalized = input.replace(/[^\d.,]/g, "").replace(",", ".");
  if (normalized.length === 0) return null;

  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}

/**
 * What an amount field keeps of typed or pasted text. A physical keyboard or a
 * paste is not bound by the numeric pad: "1'200.50" keeps its digits, letters
 * are dropped instead of sitting in the field next to an amount that ignores them.
 */
export function amountCharacters(input: string): string {
  return input.replace(/[^\d.,]/g, "");
}

/** Cents: the smallest unit of every currency the app handles. */
const MAX_DECIMALS = 2;

/**
 * Whether the text carries more decimals than money has. The field refuses
 * the keystroke that would add a third rather than rounding it: "12.345" was
 * read as 12.345, sent and stored as is.
 */
export function exceedsCents(input: string): boolean {
  const [, decimals = ""] = input.replace(",", ".").split(".");
  return decimals.replace(/\D/g, "").length > MAX_DECIMALS;
}

/**
 * Seeds an amount field's text. Only for the initial value and for an amount
 * changed from outside the field — a field never re-renders its own text from
 * this, or a trailing separator would disappear as the user typed it.
 */
export function seedAmountText(amount: number | null): string {
  if (amount === null) return "";
  return Number.isInteger(amount)
    ? String(amount)
    : amount.toFixed(MAX_DECIMALS);
}

/**
 * The typed text with the Swiss thousands separator in its whole part:
 * "1686.48" reads « 1’686.48 », the decimals left as typed.
 */
export function groupThousands(text: string): string {
  const [, whole = text, rest = ""] = /^(\d*)(.*)$/.exec(text) ?? [];
  return `${whole.replace(/\B(?=(\d{3})+$)/g, "’")}${rest}`;
}
