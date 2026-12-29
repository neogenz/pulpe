import { describe, expect, it } from 'bun:test';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import { definedOnly, encryptMoneyColumns } from './row-encoders';

const dek = Buffer.from('key of user-1');
const encryption = {
  encryptAmount: (amount: number, key: Buffer) => `${amount} with ${key}`,
} as unknown as EncryptionPort;

describe('encryptMoneyColumns', () => {
  it('encrypts both amounts with the key of the user and names the currency columns', () => {
    expect(
      encryptMoneyColumns(
        encryption,
        {
          amount: 95,
          originalAmount: 100,
          originalCurrency: 'EUR',
          targetCurrency: 'CHF',
          exchangeRate: 0.95,
        },
        dek,
      ),
    ).toStrictEqual({
      amount: '95 with key of user-1',
      original_amount: '100 with key of user-1',
      original_currency: 'EUR',
      target_currency: 'CHF',
      exchange_rate: 0.95,
    });
  });

  it('clears with null and names no column the patch left out', () => {
    expect(
      encryptMoneyColumns(
        encryption,
        { amount: undefined, originalAmount: null, exchangeRate: null },
        dek,
      ),
    ).toStrictEqual({ original_amount: null, exchange_rate: null });
  });

  it('encrypts a zero instead of storing nothing', () => {
    expect(encryptMoneyColumns(encryption, { amount: 0 }, dek)).toStrictEqual({
      amount: '0 with key of user-1',
    });
  });
});

it('definedOnly keeps null, false and empty values', () => {
  expect(
    definedOnly({ a: null, b: false, c: '', d: 0, e: undefined }),
  ).toStrictEqual({ a: null, b: false, c: '', d: 0 });
});
