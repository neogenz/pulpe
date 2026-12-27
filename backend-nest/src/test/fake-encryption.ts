import { Buffer } from 'node:buffer';
import { mock } from 'bun:test';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';

const decode = <Fallback>(cipher: string | null, fallback: Fallback) =>
  cipher?.startsWith('enc:') ? Number(cipher.slice(4)) : fallback;

/**
 * Keeps amounts readable: 42 is stored as `enc:42` and read back as 42. A
 * column read without decryption, or written in clear, therefore shows.
 */
export const fakeEncryption = (
  overrides: Partial<EncryptionPort> = {},
): EncryptionPort =>
  ({
    getDekFor: mock(async () => Buffer.alloc(32)),
    ensureDekFor: mock(async () => Buffer.alloc(32)),
    encryptAmount: mock((amount: number) => `enc:${amount}`),
    decryptAmount: mock((cipher: string) => {
      const amount = decode(cipher, null);
      if (amount === null) throw new Error(`Not an amount: ${cipher}`);
      return amount;
    }),
    tryDecryptAmount: mock(
      (cipher: string | null, _dek: Buffer, fallback: number | null) =>
        decode(cipher, fallback),
    ),
    decryptRowAmountFields: mock(
      <T extends { amount: string | null; original_amount: string | null }>(
        row: T,
      ) => ({
        ...row,
        amount: decode(row.amount, 0),
        original_amount: decode(row.original_amount, null),
      }),
    ),
    ...overrides,
  }) as unknown as EncryptionPort;

const READ_KEY = Buffer.alloc(32, 1);

/** Same double, but an amount encrypted with the key of `getDekFor` fails the test. */
export const writeKeyEncryption = (
  overrides: Partial<EncryptionPort> = {},
): EncryptionPort =>
  fakeEncryption({
    getDekFor: mock(async () => READ_KEY),
    encryptAmount: mock((amount: number, dek: Buffer) => {
      if (dek === READ_KEY) throw new Error('Encrypted with the read key');
      return `enc:${amount}`;
    }),
    ...overrides,
  });
