import { InjectionToken } from '@angular/core';
import {
  CLIENT_KEY_LENGTH_BYTES,
  hexToUint8Array,
  uint8ArrayToHex,
} from 'pulpe-shared';

// Deterministic client key for demo mode. Not a secret — demo data is public.
// Allows demo mode to use the same encryption code path as real users.
export const DEMO_CLIENT_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

export async function deriveClientKey(
  password: string,
  saltHex: string,
  iterations: number,
): Promise<string> {
  const encoder = new TextEncoder();
  const salt = hexToUint8Array(saltHex);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    CLIENT_KEY_LENGTH_BYTES * 8,
  );

  return uint8ArrayToHex(new Uint8Array(derivedBits));
}

/**
 * `deriveClientKey`, reached through DI. The derivation itself is unchanged —
 * this only gives a test a way to stand in for a PBKDF2 round it does not want
 * to pay for, without stubbing the Web Crypto API underneath it.
 *
 * Every caller goes through the token; importing `deriveClientKey` directly
 * leaves a spec unable to control it, because `vi.mock` on a first-party path
 * is silently ignored under the AOT test builder.
 */
export const DERIVE_CLIENT_KEY = new InjectionToken<typeof deriveClientKey>(
  'DERIVE_CLIENT_KEY',
  { providedIn: 'root', factory: () => deriveClientKey },
);
