import { describe, expect, it } from 'bun:test';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import { definedOnly, encryptMoneyColumns } from './row-encoders';

const user = { id: 'user-1', clientKey: Buffer.alloc(32, 1) };
const encryption = {
  ensureUserDEK: async () => Buffer.from('key of user-1'),
  encryptAmount: (amount: number, dek: Buffer) => `${amount} with ${dek}`,
} as unknown as EncryptionPort;

describe('encryptMoneyColumns', () => {
  it('encrypts both amounts with the key of the user and names the currency columns', async () => {
    expect(
      await encryptMoneyColumns(
        encryption,
        {
          amount: 95,
          originalAmount: 100,
          originalCurrency: 'EUR',
          targetCurrency: 'CHF',
          exchangeRate: 0.95,
        },
        user,
      ),
    ).toStrictEqual({
      amount: '95 with key of user-1',
      original_amount: '100 with key of user-1',
      original_currency: 'EUR',
      target_currency: 'CHF',
      exchange_rate: 0.95,
    });
  });

  it('clears with null and names no column the patch left out', async () => {
    expect(
      await encryptMoneyColumns(
        encryption,
        { amount: undefined, originalAmount: null, exchangeRate: null },
        user,
      ),
    ).toStrictEqual({ original_amount: null, exchange_rate: null });
  });

  it('encrypts a zero instead of storing nothing', async () => {
    expect(
      await encryptMoneyColumns(encryption, { amount: 0 }, user),
    ).toStrictEqual({ amount: '0 with key of user-1' });
  });
});

it('definedOnly keeps null, false and empty values', () => {
  expect(
    definedOnly({ a: null, b: false, c: '', d: 0, e: undefined }),
  ).toStrictEqual({ a: null, b: false, c: '', d: 0 });
});
