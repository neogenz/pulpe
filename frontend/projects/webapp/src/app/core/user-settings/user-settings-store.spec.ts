import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import {
  ApplicationRef,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { UserSettingsStore } from './user-settings-store';
import { UserSettingsApi } from './user-settings-api';
import { STORAGE_KEYS } from '../storage/storage-keys';
import { StorageService } from '../storage/storage.service';
import { AuthStore } from '../auth/auth-store';
import { ClientKeyService } from '../encryption/client-key.service';
import { DemoModeService } from '../demo/demo-mode.service';
import type { UserSettings } from 'pulpe-shared';
import { createMockDataCache } from '@core/testing';

const mockCache = createMockDataCache();

describe('UserSettingsStore', () => {
  let store: UserSettingsStore;
  let mockApi: Partial<UserSettingsApi>;

  const mockSettings: UserSettings = {
    payDayOfMonth: 25,
    currency: 'CHF',
    showCurrencySelector: false,
    locale: 'fr',
  };

  beforeEach(() => {
    localStorage.clear();
    mockCache.get.mockReturnValue(null);
    mockCache.set.mockClear();
    mockCache.clear.mockClear();

    mockApi = {
      getSettings$: vi
        .fn()
        .mockReturnValue(of({ data: mockSettings, success: true })),
      updateSettings$: vi.fn(),
      deleteAccount: vi.fn(),
      cache: mockCache as unknown as UserSettingsApi['cache'],
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        UserSettingsStore,
        { provide: UserSettingsApi, useValue: mockApi },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: signal(true) },
        },
        {
          provide: ClientKeyService,
          useValue: { hasClientKey: signal(true) },
        },
        {
          provide: DemoModeService,
          useValue: { isDemoMode: signal(false) },
        },
      ],
    });

    store = TestBed.inject(UserSettingsStore);
  });

  describe('Error propagation', () => {
    it('should expose the error via error() when the loader fails', async () => {
      mockApi.getSettings$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Network failure')));

      store = TestBed.inject(UserSettingsStore);
      store.reload();

      await vi.waitFor(() => {
        expect(store.error()).toBeTruthy();
        expect(store.error()).toBeInstanceOf(Error);
        expect((store.error() as Error).message).toBe('Network failure');
      });
    });

    it('should not have settings data when loader fails without prior cache', async () => {
      mockApi.getSettings$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Server error')));

      store = TestBed.inject(UserSettingsStore);
      store.reload();

      await vi.waitFor(() => {
        expect(store.settings()).toBeUndefined();
        expect(store.error()).toBeTruthy();
      });
    });
  });

  describe('Successful load', () => {
    it('should load settings and expose them via settings()', async () => {
      await vi.waitFor(() => {
        expect(store.settings()).toEqual(mockSettings);
        expect(store.payDayOfMonth()).toBe(25);
        expect(store.error()).toBeUndefined();
      });
    });
  });

  describe('updateSettings', () => {
    it('should call API and return updated settings', async () => {
      const updated: UserSettings = {
        payDayOfMonth: 15,
        currency: 'CHF',
        showCurrencySelector: false,
        locale: 'fr',
      };
      mockApi.updateSettings$ = vi
        .fn()
        .mockReturnValue(of({ data: updated, success: true }));

      const result = await store.updateSettings({ payDayOfMonth: 15 });

      expect(result).toEqual(updated);
      expect(mockApi.updateSettings$).toHaveBeenCalledWith({
        payDayOfMonth: 15,
      });
    });

    it('should update local settings signal after API call', async () => {
      const updated: UserSettings = {
        payDayOfMonth: 15,
        currency: 'CHF',
        showCurrencySelector: false,
        locale: 'fr',
      };
      mockApi.updateSettings$ = vi
        .fn()
        .mockReturnValue(of({ data: updated, success: true }));

      await store.updateSettings({ payDayOfMonth: 15 });

      expect(store.settings()).toEqual(updated);
      expect(store.payDayOfMonth()).toBe(15);
    });
  });

  describe('deleteAccount', () => {
    it('should call API deleteAccount', async () => {
      mockApi.deleteAccount = vi.fn().mockResolvedValue({ success: true });

      await store.deleteAccount();

      expect(mockApi.deleteAccount).toHaveBeenCalled();
    });
  });

  describe('reset', () => {
    it('should clear the API cache', () => {
      store.reset();
      expect(mockCache.clear).toHaveBeenCalled();
    });

    it('should reset settings() to null so previous user data does not leak', async () => {
      const previousUserSettings: UserSettings = {
        payDayOfMonth: 25,
        currency: 'EUR',
        showCurrencySelector: false,
        locale: 'fr',
      };
      mockApi.getSettings$ = vi
        .fn()
        .mockReturnValue(of({ data: previousUserSettings, success: true }));
      store.reload();

      await vi.waitFor(() => {
        expect(store.currency()).toBe('EUR');
        expect(store.payDayOfMonth()).toBe(25);
      });

      store.reset();

      expect(store.settings()).toBeNull();
      expect(store.currency()).toBe('CHF');
      expect(store.payDayOfMonth()).toBeNull();
    });
  });

  describe('reload', () => {
    it('should trigger a fresh load from API', async () => {
      await vi.waitFor(() => {
        expect(store.settings()).toEqual(mockSettings);
      });

      const newSettings: UserSettings = {
        payDayOfMonth: 10,
        currency: 'CHF',
        showCurrencySelector: false,
        locale: 'fr',
      };
      mockApi.getSettings$ = vi
        .fn()
        .mockReturnValue(of({ data: newSettings, success: true }));

      store.reload();

      await vi.waitFor(() => {
        expect(store.settings()).toEqual(newSettings);
      });
    });
  });

  describe('a reload still in flight when a write lands', () => {
    it('should keep the written settings when the late reload answers with the old ones', async () => {
      await vi.waitFor(() => {
        expect(store.settings()).toEqual(mockSettings);
      });
      const late = new Subject<{ data: UserSettings; success: true }>();
      mockApi.getSettings$ = vi.fn().mockReturnValue(late);
      store.reload();
      await vi.waitFor(() => {
        expect(mockApi.getSettings$).toHaveBeenCalledOnce();
      });

      const written = { ...mockSettings, defaultAccountId: 'acc-1' };
      mockApi.updateSettings$ = vi
        .fn()
        .mockReturnValue(of({ data: written, success: true }));
      await store.setDefaultAccount('acc-1');
      late.next({ data: mockSettings, success: true });
      late.complete();
      await TestBed.inject(ApplicationRef).whenStable();

      expect(store.defaultAccountId()).toBe('acc-1');
    });
  });

  describe('default account (PUL-378)', () => {
    const REVOLUT_ID = '00000000-0000-4000-8000-000000000b02';

    it('is « Aucun » until a default account is set', async () => {
      await vi.waitFor(() => expect(store.settings()).toEqual(mockSettings));

      expect(store.defaultAccountId()).toBeNull();
    });

    it('CA28, CA47: writes the account, and both screens read the answer', async () => {
      await vi.waitFor(() => expect(store.settings()).toEqual(mockSettings));
      mockApi.updateSettings$ = vi.fn().mockReturnValue(
        of({
          data: { ...mockSettings, defaultAccountId: REVOLUT_ID },
          success: true,
        }),
      );

      await store.setDefaultAccount(REVOLUT_ID);

      expect(mockApi.updateSettings$).toHaveBeenCalledWith({
        defaultAccountId: REVOLUT_ID,
      });
      expect(store.defaultAccountId()).toBe(REVOLUT_ID);
    });

    it('CA34: « Aucun » is sent as an explicit null', async () => {
      await vi.waitFor(() => expect(store.settings()).toEqual(mockSettings));
      mockApi.updateSettings$ = vi.fn().mockReturnValue(
        of({
          data: { ...mockSettings, defaultAccountId: null },
          success: true,
        }),
      );

      await store.setDefaultAccount(null);

      expect(mockApi.updateSettings$).toHaveBeenCalledWith({
        defaultAccountId: null,
      });
      expect(store.defaultAccountId()).toBeNull();
    });
  });
});

describe('UserSettingsStore — loading conditions', () => {
  beforeEach(() => {
    localStorage.clear();
    mockCache.get.mockReturnValue(null);
    mockCache.set.mockClear();
  });

  it('should fall back to the persisted currency snapshot while settings are not loaded', () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        UserSettingsStore,
        {
          provide: UserSettingsApi,
          useValue: { getSettings$: vi.fn(), cache: mockCache },
        },
        {
          provide: StorageService,
          useValue: {
            get: vi.fn((key: string) =>
              key === STORAGE_KEYS.SETTINGS_CURRENCY ? 'EUR' : null,
            ),
            setString: vi.fn(),
          },
        },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: signal(false) },
        },
        {
          provide: ClientKeyService,
          useValue: { hasClientKey: signal(false) },
        },
        {
          provide: DemoModeService,
          useValue: { isDemoMode: signal(false) },
        },
      ],
    });

    const store = TestBed.inject(UserSettingsStore);

    expect(store.settings()).toBeUndefined();
    expect(store.currency()).toBe('EUR');
  });

  it('should fall back to the persisted language snapshot while settings are not loaded', () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        UserSettingsStore,
        {
          provide: UserSettingsApi,
          useValue: { getSettings$: vi.fn(), cache: mockCache },
        },
        {
          provide: StorageService,
          useValue: {
            get: vi.fn((key: string) =>
              key === STORAGE_KEYS.SETTINGS_LANGUAGE ? 'de' : null,
            ),
            setString: vi.fn(),
          },
        },
        { provide: AuthStore, useValue: { isAuthenticated: signal(false) } },
        {
          provide: ClientKeyService,
          useValue: { hasClientKey: signal(false) },
        },
        { provide: DemoModeService, useValue: { isDemoMode: signal(false) } },
      ],
    });

    const store = TestBed.inject(UserSettingsStore);

    // Signed out, so the settings resource never resolves. The sign-in screen
    // still has to render in the language the user chose — which is why the
    // storage key is `app`-scoped and not purged on logout.
    expect(store.settings()).toBeUndefined();
    expect(store.locale()).toBe('de');
  });

  it('should write the language snapshot once server settings arrive', async () => {
    const setString = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        UserSettingsStore,
        {
          provide: UserSettingsApi,
          useValue: {
            getSettings$: vi.fn().mockReturnValue(
              of({
                success: true,
                data: {
                  payDayOfMonth: 25,
                  currency: 'CHF',
                  showCurrencySelector: false,
                  locale: 'it',
                } satisfies UserSettings,
              }),
            ),
            cache: mockCache,
          },
        },
        {
          provide: StorageService,
          useValue: { get: vi.fn(() => null), setString },
        },
        { provide: AuthStore, useValue: { isAuthenticated: signal(true) } },
        {
          provide: ClientKeyService,
          useValue: { hasClientKey: signal(true) },
        },
        { provide: DemoModeService, useValue: { isDemoMode: signal(false) } },
      ],
    });

    const store = TestBed.inject(UserSettingsStore);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(store.locale()).toBe('it');
    expect(setString).toHaveBeenCalledWith(
      STORAGE_KEYS.SETTINGS_LANGUAGE,
      'it',
    );
  });

  it('should keep the startup language when the server has no preference', async () => {
    const setString = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        UserSettingsStore,
        {
          provide: UserSettingsApi,
          useValue: {
            getSettings$: vi.fn().mockReturnValue(
              of({
                success: true,
                data: {
                  payDayOfMonth: null,
                  currency: 'CHF',
                  showCurrencySelector: false,
                } satisfies UserSettings,
              }),
            ),
            cache: mockCache,
          },
        },
        {
          provide: StorageService,
          useValue: {
            get: vi.fn((key: string) =>
              key === STORAGE_KEYS.SETTINGS_LANGUAGE ? 'de' : null,
            ),
            setString,
          },
        },
        { provide: AuthStore, useValue: { isAuthenticated: signal(true) } },
        {
          provide: ClientKeyService,
          useValue: { hasClientKey: signal(true) },
        },
        { provide: DemoModeService, useValue: { isDemoMode: signal(false) } },
      ],
    });

    const store = TestBed.inject(UserSettingsStore);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(store.locale()).toBe('de');
    expect(setString).not.toHaveBeenCalledWith(
      STORAGE_KEYS.SETTINGS_LANGUAGE,
      expect.anything(),
    );
  });

  it('should not load settings when user is not authenticated', async () => {
    const getSettingsSpy = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        UserSettingsStore,
        {
          provide: UserSettingsApi,
          useValue: { getSettings$: getSettingsSpy, cache: mockCache },
        },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: signal(false) },
        },
        {
          provide: ClientKeyService,
          useValue: { hasClientKey: signal(true) },
        },
        {
          provide: DemoModeService,
          useValue: { isDemoMode: signal(false) },
        },
      ],
    });

    const store = TestBed.inject(UserSettingsStore);
    await new Promise((r) => setTimeout(r, 50));

    expect(store.settings()).toBeUndefined();
    expect(getSettingsSpy).not.toHaveBeenCalled();
  });

  it('should not load when client key is missing and not in demo mode', async () => {
    const getSettingsSpy = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        UserSettingsStore,
        {
          provide: UserSettingsApi,
          useValue: { getSettings$: getSettingsSpy, cache: mockCache },
        },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: signal(true) },
        },
        {
          provide: ClientKeyService,
          useValue: { hasClientKey: signal(false) },
        },
        {
          provide: DemoModeService,
          useValue: { isDemoMode: signal(false) },
        },
      ],
    });

    const store = TestBed.inject(UserSettingsStore);
    await new Promise((r) => setTimeout(r, 50));

    expect(store.settings()).toBeUndefined();
    expect(getSettingsSpy).not.toHaveBeenCalled();
  });

  it('should load in demo mode even without client key', async () => {
    const demoSettings: UserSettings = {
      payDayOfMonth: 25,
      currency: 'CHF',
      showCurrencySelector: false,
      locale: 'fr',
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        UserSettingsStore,
        {
          provide: UserSettingsApi,
          useValue: {
            getSettings$: vi
              .fn()
              .mockReturnValue(of({ data: demoSettings, success: true })),
            cache: mockCache,
          },
        },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: signal(true) },
        },
        {
          provide: ClientKeyService,
          useValue: { hasClientKey: signal(false) },
        },
        {
          provide: DemoModeService,
          useValue: { isDemoMode: signal(true) },
        },
      ],
    });

    const store = TestBed.inject(UserSettingsStore);

    await vi.waitFor(() => {
      expect(store.settings()).toEqual(demoSettings);
    });
  });
});
