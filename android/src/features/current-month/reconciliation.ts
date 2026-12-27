import {
  CURRENCY_METADATA,
  hasCents,
  type ReconciliationVerdict,
  type SupportedCurrency,
  type TransactionCreate,
} from "pulpe-shared";

export {
  buildComparison,
  type Comparison,
  type SuggestionRow,
  type TouchedRow,
} from "pulpe-shared";

/** Never a saving: the gap came in or went out, it was not set aside. */
export type ReconciliationAdjustment = Exclude<
  ReconciliationVerdict,
  { kind: "upToDate" }
>;

/**
 * One checked, free entry on the budget the reconciliation was opened on.
 * Stamped now on both sides: the adjustment is a fact of today, already seen.
 */
export function buildAdjustmentPayload(input: {
  budgetId: string;
  name: string;
  adjustment: ReconciliationAdjustment;
  now: Date;
}): TransactionCreate {
  const stamp = input.now.toISOString();
  return {
    budgetId: input.budgetId,
    name: input.name.trim(),
    amount: input.adjustment.amount,
    kind: input.adjustment.kind,
    transactionDate: stamp,
    checkedAt: stamp,
  };
}

/**
 * The sample figures are the story, not the user's data: « Masquer les
 * montants » leaves them be, so they skip the masking formatter and keep its
 * digits and separators (`890` / `3.80` in CHF, `3,80` in EUR).
 */
export function plain(value: number, currency: SupportedCurrency): string {
  const digits = hasCents(value) ? 2 : 0;
  return new Intl.NumberFormat(CURRENCY_METADATA[currency].numberLocale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

const OR_WORD = { fr: "ou", en: "or", de: "oder", it: "o" } as const;

/** « A, B ou C »: the names of the language's disjunctive list, as `Intl.ListFormat` would, which Hermes does not ship. */
export function joinDisjunctive(
  names: readonly string[],
  locale: string,
): string {
  const word =
    OR_WORD[locale.slice(0, 2) as keyof typeof OR_WORD] ?? OR_WORD.en;
  if (names.length <= 1) return names.join("");
  const head = names.slice(0, -1).join(", ");
  // English writes a comma before « or » once there are three names.
  const comma = locale.startsWith("en") && names.length > 2 ? "," : "";
  return `${head}${comma} ${word} ${names.at(-1)}`;
}
