import type { Buffer } from 'node:buffer';

/**
 * EncryptionPort — port interface used by application use cases for encryption operations.
 *
 * The concrete implementation is `AesGcmCryptoService`. Consumers inject this port via the
 * `ENCRYPTION_PORT` DI token to stay decoupled from the concrete service. (See encryption.module.ts wiring.)
 *
 * NOTE: this interface is the SUPPORTED surface — methods on AesGcmCryptoService not listed here
 * are reserved for the encryption controller (recovery flows, PIN change, key wrap/unwrap, etc.).
 */
export interface EncryptionPort {
  /** Validate the client key against an existing key-check canary. Never bootstraps it. */
  verifyExistingKeyCheck(userId: string, clientKey: Buffer): Promise<boolean>;
  /** Require a current key-check proof, once per HTTP request and on every non-HTTP call. */
  ensureUserDEK(userId: string, clientKey: Buffer): Promise<Buffer>;
  /** Initialize or validate the disposable demo vault with its server-owned fixed key. */
  ensureDemoUserDEK(userId: string): Promise<Buffer>;
  /** Key for reads: rejects a key the canary refuses, tolerates an account without a canary. */
  getUserDEK(userId: string, clientKey: Buffer): Promise<Buffer>;
  /** Wrap a 32-byte secret (an agent's vault key) with MCP_WRAPPING_KEY, base64. */
  wrapSecret(secret: Buffer): string;
  /** Inverse of `wrapSecret`; throws on a tampered payload or a different wrapping key. */
  unwrapSecret(wrapped: string): Buffer;
  /** Convenience wrapper around getUserDEK for an authenticated user. */
  getDekFor(user: {
    readonly id: string;
    readonly clientKey: Buffer;
  }): Promise<Buffer>;

  /** Decrypt amount; throw on failure. */
  decryptAmount(ciphertext: string, dek: Buffer): number;
  /** Decrypt amount with fallback; never throw. */
  tryDecryptAmount(
    ciphertext: string,
    dek: Buffer,
    fallbackAmount: number,
  ): number;
  tryDecryptAmount(
    ciphertext: string | null,
    dek: Buffer,
    fallbackAmount: number,
  ): number;
  tryDecryptAmount(ciphertext: string, dek: Buffer, fallbackAmount: null): null;
  /** Encrypt amount as base64. */
  encryptAmount(amount: number, dek: Buffer): string;

  /** Decrypt `amount` and `original_amount` fields on a row. */
  decryptRowAmountFields<
    T extends { amount: string | null; original_amount: string | null },
  >(
    row: T,
    dek: Buffer,
  ): Omit<T, 'amount' | 'original_amount'> & {
    amount: number;
    original_amount: number | null;
  };

  /** Encrypt amount + return DB shape `{ amount: ciphertext }` for inserts. */
  prepareAmountData(
    amount: number,
    userId: string,
    clientKey: Buffer,
  ): Promise<{ amount: string }>;
  /** Encrypt multiple amounts at once (batch). */
  prepareAmountsData(
    amounts: number[],
    userId: string,
    clientKey: Buffer,
  ): Promise<{ amount: string }[]>;
  /**
   * Deterministic keyed fingerprints (HMAC-SHA256, hex), one per material.
   * Per-user server key: never reversible to the material, stable across PIN
   * changes, different for two users holding the same material.
   */
  fingerprints(userId: string, materials: readonly string[]): string[];
  /** Encrypt optional amount; null/undefined input → null output. */
  encryptOptionalAmount(
    amount: number | null | undefined,
    userId: string,
    clientKey: Buffer,
  ): Promise<string | null>;
}

export const ENCRYPTION_PORT = Symbol('ENCRYPTION_PORT');
