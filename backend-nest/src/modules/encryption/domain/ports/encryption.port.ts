import type { Buffer } from 'node:buffer';

export interface VaultOwner {
  readonly id: string;
  readonly clientKey: Buffer;
}

/**
 * The encryption surface of every module outside this one. `AesGcmCryptoService` implements it;
 * its methods not listed here are reserved for the encryption use cases (recovery flows, PIN
 * change, key wrap/unwrap, etc.), see ADR-0008.
 */
export interface EncryptionPort {
  /** Key for reads: rejects a key the canary refuses, tolerates an account without a canary. */
  getDekFor(user: VaultOwner): Promise<Buffer>;
  /** Key for writes: requires a current key-check proof, once per HTTP request and on every non-HTTP call. */
  ensureDekFor(user: VaultOwner): Promise<Buffer>;
  /** Initialize or validate the disposable demo vault with its server-owned fixed key. */
  ensureDemoUserDEK(userId: string): Promise<Buffer>;
  /** Wrap a 32-byte secret (an agent's vault key) with MCP_WRAPPING_KEY, base64. */
  wrapSecret(secret: Buffer): string;
  /** Inverse of `wrapSecret`; throws on a tampered payload or a different wrapping key. */
  unwrapSecret(wrapped: string): Buffer;

  /** Decrypt amount; throw on failure. */
  decryptAmount(ciphertext: string, dek: Buffer): number;
  /** Decrypt amount; the fallback when it is absent, or unreadable (logged). Never throw. */
  tryDecryptAmount<Fallback extends number | null>(
    ciphertext: string | null,
    dek: Buffer,
    fallback: Fallback,
  ): number | Fallback;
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

  /**
   * Deterministic keyed fingerprints (HMAC-SHA256, hex), one per material.
   * Per-user server key: never reversible to the material, stable across PIN
   * changes, different for two users holding the same material.
   */
  fingerprints(userId: string, materials: readonly string[]): string[];
}

export const ENCRYPTION_PORT = Symbol('ENCRYPTION_PORT');
