import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '../logging/logger';
import { STORAGE_KEYS, type StorageKey } from './storage-keys';
import { StorageService } from './storage.service';

const CLIENT_KEY = 'a'.repeat(64);

/** What a browser already holds: every version of the app wrote this shape. */
function storedEntry(data: unknown): string {
  return JSON.stringify({ version: 1, data, updatedAt: '2026-01-01' });
}

describe('StorageService', () => {
  let service: StorageService;
  const warn = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    warn.mockClear();

    TestBed.configureTestingModule({
      providers: [{ provide: Logger, useValue: { warn } }],
    });
    service = TestBed.inject(StorageService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('should read an entry written by an earlier version of the app', () => {
    localStorage.setItem(STORAGE_KEYS.SETTINGS_CURRENCY, storedEntry('EUR'));

    expect(service.get(STORAGE_KEYS.SETTINGS_CURRENCY)).toBe('EUR');
  });

  it('should write the entry shape every version of the app reads', () => {
    service.set(STORAGE_KEYS.BUDGET_SHOW_ONLY_UNCHECKED, false);

    expect(
      JSON.parse(
        localStorage.getItem(STORAGE_KEYS.BUDGET_SHOW_ONLY_UNCHECKED)!,
      ),
    ).toEqual({ version: 1, data: false, updatedAt: expect.any(String) });
    expect(service.get(STORAGE_KEYS.BUDGET_SHOW_ONLY_UNCHECKED)).toBe(false);
  });

  it('should keep session keys out of localStorage', () => {
    service.set(STORAGE_KEYS.VAULT_CLIENT_KEY_SESSION, CLIENT_KEY);

    expect(service.get(STORAGE_KEYS.VAULT_CLIENT_KEY_SESSION)).toBe(CLIENT_KEY);
    expect(localStorage).toHaveLength(0);

    service.remove(STORAGE_KEYS.VAULT_CLIENT_KEY_SESSION);

    expect(sessionStorage).toHaveLength(0);
  });

  it('should return null without a warning when nothing is stored', () => {
    expect(service.get(STORAGE_KEYS.SETTINGS_CURRENCY)).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['broken JSON', 'not valid json {'],
    ['a value without its version', JSON.stringify({ data: 'EUR' })],
    ['a bare value', JSON.stringify('EUR')],
    ['a value the key does not allow', storedEntry('USD')],
  ])('should ignore %s and warn', (_case, raw) => {
    localStorage.setItem(STORAGE_KEYS.SETTINGS_CURRENCY, raw);

    expect(service.get(STORAGE_KEYS.SETTINGS_CURRENCY)).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
  });

  it('should not write a value the key does not allow', () => {
    service.set(STORAGE_KEYS.VAULT_CLIENT_KEY_LOCAL, 'too-short');

    expect(localStorage).toHaveLength(0);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('should survive a browser that refuses storage', () => {
    const refused = () => {
      throw new Error('storage disabled');
    };
    const storage = {
      getItem: refused,
      setItem: refused,
      removeItem: refused,
      'pulpe-anything': 'x',
    };
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('sessionStorage', storage);

    expect(service.get(STORAGE_KEYS.SETTINGS_CURRENCY)).toBeNull();
    expect(() => {
      service.set(STORAGE_KEYS.SETTINGS_CURRENCY, 'CHF');
      service.remove(STORAGE_KEYS.SETTINGS_CURRENCY);
      service.clearAllUserData();
    }).not.toThrow();
    // get, set, remove, then both storages at sign-out
    expect(warn).toHaveBeenCalledTimes(5);
  });

  describe('clearAllUserData()', () => {
    // Written out by hand on purpose: this is what stays in the browser once
    // someone signs out, so a changed scope has to be changed here too.
    const KEPT_ON_THE_DEVICE: StorageKey[] = [
      'pulpe-net-worth-intro-seen',
      'pulpe-reconcile-guide-seen',
      'pulpe-separated-guide-seen',
      'pulpe-android-beta-invite-dismissed',
      'pulpe-settings-currency',
      'pulpe-settings-language',
      'pulpe-vault-client-key-local',
      'pulpe-tour-intro',
      'pulpe-whats-new-dismissed',
      'pulpe-whats-new-shown',
      'pulpe-feedback-prompt',
      'pulpe-dev-feature-flags',
    ];

    it('should clear the account and keep the device', () => {
      for (const key of Object.values(STORAGE_KEYS)) {
        localStorage.setItem(key, 'x');
        sessionStorage.setItem(key, 'x');
      }

      service.clearAllUserData();

      expect(Object.keys(localStorage).sort()).toEqual(
        [...KEPT_ON_THE_DEVICE].sort(),
      );
      expect(Object.keys(sessionStorage).sort()).toEqual(
        [...KEPT_ON_THE_DEVICE].sort(),
      );
    });

    it('should clear keys of older versions, except the tours seen on the device', () => {
      localStorage.setItem('pulpe-budget-from-an-old-version', 'x');
      localStorage.setItem('pulpe-tour-current-month', 'x');
      localStorage.setItem('third-party-analytics', 'x');

      service.clearAllUserData();

      expect(Object.keys(localStorage).sort()).toEqual([
        'pulpe-tour-current-month',
        'third-party-analytics',
      ]);
    });
  });
});
