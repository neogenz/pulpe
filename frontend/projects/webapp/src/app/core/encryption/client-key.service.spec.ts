import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { STORAGE_KEYS, StorageService, type StorageKey } from '../storage';
import { ClientKeyService } from './client-key.service';

const { VAULT_CLIENT_KEY_SESSION, VAULT_CLIENT_KEY_LOCAL } = STORAGE_KEYS;
const { VAULT_KEY_VALIDATED_AT } = STORAGE_KEYS;

const SESSION_KEY = 'a1'.repeat(32);
const LOCAL_KEY = 'b2'.repeat(32);
const DIRECT_KEY = 'd4'.repeat(32);
const MALFORMED_KEY = 'not-a-hex-key';
const NOW = new Date('2026-01-15T12:00:00Z');

describe('ClientKeyService', () => {
  let service: ClientKeyService;
  let storage: StorageService;

  /** Seeds what the browser already holds, past the checks of StorageService. */
  function seed(area: Storage, key: StorageKey, data: unknown): void {
    area.setItem(key, JSON.stringify({ version: 1, data, updatedAt: '' }));
  }

  /** The same browser after a page reload. */
  function reloaded(): ClientKeyService {
    TestBed.resetTestingModule();
    const next = TestBed.inject(ClientKeyService);
    next.initialize();
    return next;
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    service = TestBed.inject(ClientKeyService);
    storage = TestBed.inject(StorageService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('should start without a key', () => {
    service.initialize();

    expect(service.clientKeyHex()).toBeNull();
    expect(service.hasClientKey()).toBe(false);
    expect(service.needsServerValidation()).toBe(false);
  });

  describe('initialize()', () => {
    it('should prefer the key of this tab over the remembered one', () => {
      seed(sessionStorage, VAULT_CLIENT_KEY_SESSION, SESSION_KEY);
      seed(localStorage, VAULT_CLIENT_KEY_LOCAL, LOCAL_KEY);

      service.initialize();

      expect(service.clientKeyHex()).toBe(SESSION_KEY);
      // Another tab may have changed the PIN since.
      expect(service.needsServerValidation()).toBe(true);
    });

    it.each([
      ['3 minutes ago', 3, false],
      ['10 minutes ago', 10, true],
    ])(
      'should ask the server again or not for a key validated %s',
      (_when, minutes, asks) => {
        seed(sessionStorage, VAULT_CLIENT_KEY_SESSION, SESSION_KEY);
        seed(
          sessionStorage,
          VAULT_KEY_VALIDATED_AT,
          NOW.getTime() - minutes * 60_000,
        );

        service.initialize();

        expect(service.needsServerValidation()).toBe(asks);
      },
    );

    it('should fall back to the remembered key and have it validated', () => {
      seed(localStorage, VAULT_CLIENT_KEY_LOCAL, LOCAL_KEY);

      service.initialize();

      expect(service.clientKeyHex()).toBe(LOCAL_KEY);
      expect(service.needsServerValidation()).toBe(true);
    });

    it('should skip a malformed key', () => {
      seed(sessionStorage, VAULT_CLIENT_KEY_SESSION, MALFORMED_KEY);

      service.initialize();
      expect(service.clientKeyHex()).toBeNull();

      seed(localStorage, VAULT_CLIENT_KEY_LOCAL, LOCAL_KEY);

      service.initialize();
      expect(service.clientKeyHex()).toBe(LOCAL_KEY);
    });
  });

  it('should remember a validation until the next reload', () => {
    seed(sessionStorage, VAULT_CLIENT_KEY_SESSION, SESSION_KEY);
    service.initialize();

    service.markValidated();

    expect(service.needsServerValidation()).toBe(false);
    expect(reloaded().needsServerValidation()).toBe(false);
  });

  describe('setDirectKey()', () => {
    it('should keep the key for this tab only by default', () => {
      seed(localStorage, VAULT_CLIENT_KEY_LOCAL, LOCAL_KEY);

      service.setDirectKey(DIRECT_KEY);

      expect(service.clientKeyHex()).toBe(DIRECT_KEY);
      expect(service.needsServerValidation()).toBe(false);
      expect(storage.get(VAULT_CLIENT_KEY_SESSION)).toBe(DIRECT_KEY);
      expect(localStorage.getItem(VAULT_CLIENT_KEY_LOCAL)).toBeNull();
    });

    it('should keep the key on a remembered device', () => {
      seed(sessionStorage, VAULT_CLIENT_KEY_SESSION, SESSION_KEY);

      service.setDirectKey(DIRECT_KEY, true);

      expect(storage.get(VAULT_CLIENT_KEY_LOCAL)).toBe(DIRECT_KEY);
      expect(sessionStorage.getItem(VAULT_CLIENT_KEY_SESSION)).toBeNull();
    });

    it('should refuse a malformed key', () => {
      expect(() => service.setDirectKey(MALFORMED_KEY)).toThrow(
        'Invalid client key hex',
      );
      expect(service.clientKeyHex()).toBeNull();
      expect(sessionStorage.getItem(VAULT_CLIENT_KEY_SESSION)).toBeNull();
    });

    it('should keep working in memory when the browser refuses to store', () => {
      vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

      service.setDirectKey(DIRECT_KEY);

      expect(service.clientKeyHex()).toBe(DIRECT_KEY);
      expect(reloaded().clientKeyHex()).toBeNull();
    });
  });

  it.each(['clear', 'clearPreservingDeviceTrust'] as const)(
    'should forget everything about this tab on %s()',
    (method) => {
      seed(sessionStorage, VAULT_CLIENT_KEY_SESSION, SESSION_KEY);
      seed(sessionStorage, VAULT_KEY_VALIDATED_AT, 1);
      service.initialize();
      expect(service.needsServerValidation()).toBe(true);

      service[method]();

      expect(service.clientKeyHex()).toBeNull();
      expect(service.needsServerValidation()).toBe(false);
      expect(sessionStorage).toHaveLength(0);
    },
  );

  it('should drop the remembered key only on clear()', () => {
    seed(localStorage, VAULT_CLIENT_KEY_LOCAL, LOCAL_KEY);

    service.clearPreservingDeviceTrust();
    expect(storage.get(VAULT_CLIENT_KEY_LOCAL)).toBe(LOCAL_KEY);

    service.clear();
    expect(localStorage.getItem(VAULT_CLIENT_KEY_LOCAL)).toBeNull();
  });
});
