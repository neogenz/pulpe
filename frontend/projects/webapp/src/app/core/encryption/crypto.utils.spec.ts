import { describe, it, expect } from 'vitest';
import { deriveClientKey } from './crypto.utils';

describe('deriveClientKey', () => {
  it('returns 64-character hex string', async () => {
    const password = 'test-password';
    const salt = 'a'.repeat(64);
    const iterations = 100000;

    const key = await deriveClientKey(password, salt, iterations);

    expect(key).toHaveLength(64);
    expect(/^[0-9a-f]{64}$/i.test(key)).toBe(true);
  });

  it('is deterministic with same inputs', async () => {
    const password = 'test-password';
    const salt = 'b'.repeat(64);
    const iterations = 100000;

    const key1 = await deriveClientKey(password, salt, iterations);
    const key2 = await deriveClientKey(password, salt, iterations);

    expect(key1).toBe(key2);
  });

  it('produces different key with different password', async () => {
    const salt = 'c'.repeat(64);
    const iterations = 100000;

    const key1 = await deriveClientKey('password1', salt, iterations);
    const key2 = await deriveClientKey('password2', salt, iterations);

    expect(key1).not.toBe(key2);
  });

  it('produces different key with different salt', async () => {
    const password = 'test-password';
    const iterations = 100000;

    const key1 = await deriveClientKey(password, 'd'.repeat(64), iterations);
    const key2 = await deriveClientKey(password, 'e'.repeat(64), iterations);

    expect(key1).not.toBe(key2);
  });

  it('produces different key with different iterations', async () => {
    const password = 'test-password';
    const salt = 'f'.repeat(64);

    const key1 = await deriveClientKey(password, salt, 100000);
    const key2 = await deriveClientKey(password, salt, 200000);

    expect(key1).not.toBe(key2);
  });
});
