import { type SupportedCurrency, supportedCurrencySchema } from 'pulpe-shared';

export interface Fx {
  originalAmount?: number | null;
  originalCurrency?: SupportedCurrency | null;
  targetCurrency?: SupportedCurrency | null;
  exchangeRate?: number | null;
}

/** A write in which null clears an FX field; the API types only let a client leave it out. */
export type ClearableFx<T> = Omit<T, keyof Fx> & Fx;

export function parseCurrency(
  value: string | null | undefined,
): SupportedCurrency | undefined {
  if (!value) return undefined;
  const result = supportedCurrencySchema.safeParse(value);
  return result.success ? result.data : undefined;
}

/** A null column becomes an absent key: that is what every response carries. */
export function fxFromRow(row: {
  original_amount: number | null;
  original_currency: string | null;
  target_currency: string | null;
  exchange_rate: number | null;
}) {
  return {
    originalAmount: row.original_amount ?? undefined,
    originalCurrency: parseCurrency(row.original_currency),
    targetCurrency: parseCurrency(row.target_currency),
    exchangeRate: row.exchange_rate ?? undefined,
  };
}

/** For the callers that copy or clear the four fields: an absent key there would mean "do not touch". */
export function fxOrNull(fx: Fx) {
  return {
    originalAmount: fx.originalAmount ?? null,
    originalCurrency: fx.originalCurrency ?? null,
    targetCurrency: fx.targetCurrency ?? null,
    exchangeRate: fx.exchangeRate ?? null,
  };
}
