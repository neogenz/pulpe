// The sample year the landing tells, in one place: the hero board and the three
// planning visuals draw the same months, so a visitor who adds them up gets the
// same answer everywhere. On 3 500 of income, 1 600 of recurring expense and
// 500 set aside leave 1 400 a month. Three one-off expenses, one per category the
// copy announces, take a bite out of July, August and December.
export const INCOME = 3500;
export const RECURRING = 1600;
export const SAVING = 500;
export const FULL_MONTH = INCOME - RECURRING - SAVING;

export type OneOffKind = "tax" | "holidays" | "purchase";

// Keyed by month index, January = 0.
export const ONE_OFFS: Partial<
  Record<number, { kind: OneOffKind; amount: number }>
> = {
  6: { kind: "tax", amount: 900 },
  7: { kind: "holidays", amount: 700 },
  11: { kind: "purchase", amount: 1200 },
};

export const MONTH_AVAILABLE = Array.from(
  { length: 12 },
  (_, month) => FULL_MONTH - (ONE_OFFS[month]?.amount ?? 0),
);

// The hero opens on July: the month the tax lands, the one the headline promises
// to see coming.
export const FEATURED_MONTH = 6;
