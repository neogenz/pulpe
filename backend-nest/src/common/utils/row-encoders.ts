import type { Buffer } from 'node:buffer';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { Fx } from './currency-metadata.mapper';

/** Drops the keys left undefined: a patch changes only what it names. */
export function definedOnly<T extends object>(fields: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

/** null stays null and an undefined amount stays out, so a patch can clear a column or leave it alone. */
export function encryptAmounts<
  T extends Record<string, number | null | undefined>,
>(
  encryption: EncryptionPort,
  amounts: T,
  dek: Buffer,
): Partial<Record<keyof T, string | null>> {
  return Object.fromEntries(
    Object.entries(definedOnly(amounts)).map(([column, amount]) => [
      column,
      amount == null ? null : encryption.encryptAmount(amount, dek),
    ]),
  ) as Partial<Record<keyof T, string | null>>;
}

/** The money columns of a line or a movement, for an insert as for a patch. */
export function encryptMoneyColumns(
  encryption: EncryptionPort,
  money: Fx & { amount?: number },
  dek: Buffer,
) {
  return {
    ...encryptAmounts(
      encryption,
      { amount: money.amount, original_amount: money.originalAmount },
      dek,
    ),
    ...definedOnly({
      original_currency: money.originalCurrency,
      target_currency: money.targetCurrency,
      exchange_rate: money.exchangeRate,
    }),
  };
}
