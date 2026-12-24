import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { Fx } from './currency-metadata.mapper';

/** Drops the keys left undefined: a patch changes only what it names. */
export function definedOnly<T extends object>(fields: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

/** null stays null and an undefined amount stays out, so a patch can clear a column or leave it alone. */
export async function encryptAmounts<
  T extends Record<string, number | null | undefined>,
>(
  encryption: EncryptionPort,
  amounts: T,
  user: Pick<AuthenticatedUser, 'id' | 'clientKey'>,
): Promise<Partial<Record<keyof T, string | null>>> {
  const dek = await encryption.ensureUserDEK(user.id, user.clientKey);
  return Object.fromEntries(
    Object.entries(definedOnly(amounts)).map(([column, amount]) => [
      column,
      amount == null ? null : encryption.encryptAmount(amount, dek),
    ]),
  ) as Partial<Record<keyof T, string | null>>;
}

/** The money columns of a line or a movement, for an insert as for a patch. */
export async function encryptMoneyColumns(
  encryption: EncryptionPort,
  money: Fx & { amount?: number },
  user: Pick<AuthenticatedUser, 'id' | 'clientKey'>,
) {
  return {
    ...(await encryptAmounts(
      encryption,
      { amount: money.amount, original_amount: money.originalAmount },
      user,
    )),
    ...definedOnly({
      original_currency: money.originalCurrency,
      target_currency: money.targetCurrency,
      exchange_rate: money.exchangeRate,
    }),
  };
}
