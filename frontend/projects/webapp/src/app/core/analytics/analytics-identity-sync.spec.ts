import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import type { UserSettings } from 'pulpe-shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createMockLogger,
  createMockPostHogService,
} from '../../testing/mock-posthog';
import { AuthStore } from '../auth/auth-store';
import { Logger } from '../logging/logger';
import { UserSettingsStore } from '../user-settings/user-settings-store';
import { AnalyticsIdentitySync } from './analytics-identity-sync';
import { PostHogService } from './posthog';

interface TestUser {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

const EUR_SETTINGS: UserSettings = {
  payDayOfMonth: 25,
  currency: 'EUR',
  showCurrencySelector: true,
  locale: 'fr',
};
const EUR_PROPERTIES = {
  currency: 'EUR',
  show_currency_selector: true,
  locale: 'fr',
};

describe('AnalyticsIdentitySync', () => {
  const user = signal<TestUser | null>(null);
  const isLoading = signal(false);
  const isDemo = signal(false);
  const settings = signal<UserSettings | null>(null);
  let postHog: ReturnType<typeof createMockPostHogService>;

  function signIn(next: TestUser): void {
    user.set(next);
    TestBed.tick();
  }

  beforeEach(() => {
    user.set(null);
    isLoading.set(false);
    isDemo.set(false);
    settings.set(null);
    postHog = createMockPostHogService();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: PostHogService, useValue: postHog },
        {
          provide: AuthStore,
          useValue: {
            user,
            isAuthenticated: () => user() !== null,
            isLoading,
            isEarlyAdopter: signal(false),
            isDemo,
          },
        },
        { provide: Logger, useValue: createMockLogger() },
        {
          provide: UserSettingsStore,
          useValue: { settings, locale: () => settings()?.locale ?? 'fr' },
        },
      ],
    });
    TestBed.runInInjectionContext(() =>
      TestBed.inject(AnalyticsIdentitySync).initializeAnalyticsTracking(),
    );
  });

  it.each([true, false])(
    'neither tracks nor identifies anyone before a sign-in (loading: %s)',
    (loading) => {
      isLoading.set(loading);
      settings.set(EUR_SETTINGS);
      TestBed.tick();

      expect(postHog.enableTracking).not.toHaveBeenCalled();
      expect(postHog.identify).not.toHaveBeenCalled();
      expect(postHog.setPersonProperties).not.toHaveBeenCalled();
    },
  );

  it('starts tracking and identifies the person who signs in', () => {
    signIn({ id: 'user-1', email: 'user@example.com' });

    expect(postHog.enableTracking).toHaveBeenCalledOnce();
    expect(postHog.identify).toHaveBeenCalledExactlyOnceWith('user-1', {
      supabase_user_id: 'user-1',
      early_adopter: false,
      email: 'user@example.com',
    });
  });

  it.each([
    ['a first name', { firstName: 'Alice' }, { name: 'Alice' }],
    ['a blank first name', { firstName: '   ' }, {}],
    ['no metadata', undefined, {}],
    ['only the full name Google gives', { full_name: 'Alice Martin' }, {}],
  ])('sends the name of an account with %s', (_, metadata, expected) => {
    signIn({ id: 'user-1', user_metadata: metadata });

    expect(postHog.identify).toHaveBeenCalledExactlyOnceWith('user-1', {
      supabase_user_id: 'user-1',
      early_adopter: false,
      ...expected,
    });
  });

  it('marks the demo account, and only that one', () => {
    isDemo.set(true);
    signIn({ id: 'demo-user' });
    expect(postHog.identify).toHaveBeenLastCalledWith(
      'demo-user',
      expect.objectContaining({ is_demo: true }),
    );

    user.set(null);
    isDemo.set(false);
    TestBed.tick();
    signIn({ id: 'real-user' });

    expect(postHog.identify).toHaveBeenLastCalledWith(
      'real-user',
      expect.not.objectContaining({ is_demo: true }),
    );
  });

  it('sends the settings once they are loaded, then each time they change', () => {
    signIn({ id: 'user-1' });
    expect(postHog.setPersonProperties).not.toHaveBeenCalled();

    settings.set(EUR_SETTINGS);
    TestBed.tick();
    expect(postHog.setPersonProperties).toHaveBeenCalledExactlyOnceWith(
      EUR_PROPERTIES,
    );

    settings.set({ ...EUR_SETTINGS, currency: 'CHF' });
    TestBed.tick();
    expect(postHog.setPersonProperties).toHaveBeenCalledTimes(2);
    expect(postHog.setPersonProperties).toHaveBeenLastCalledWith({
      ...EUR_PROPERTIES,
      currency: 'CHF',
    });
    expect(postHog.identify).toHaveBeenCalledOnce();
  });

  it('stops sending settings after a sign-out, whose reset is not its job', () => {
    signIn({ id: 'user-1' });
    user.set(null);
    TestBed.tick();
    settings.set(EUR_SETTINGS);
    TestBed.tick();

    expect(postHog.setPersonProperties).not.toHaveBeenCalled();
    expect(postHog.reset).not.toHaveBeenCalled();
  });

  it('identifies the person again when diagnostics are switched back on', () => {
    settings.set(EUR_SETTINGS);
    signIn({ id: 'user-1' });
    postHog.setDiagnosticSharingEnabled(false);
    TestBed.tick();
    postHog.enableTracking.mockClear();
    postHog.identify.mockClear();
    postHog.setPersonProperties.mockClear();

    postHog.setDiagnosticSharingEnabled(true);
    TestBed.tick();

    expect(postHog.enableTracking).toHaveBeenCalledOnce();
    expect(postHog.identify).toHaveBeenCalledOnce();
    expect(postHog.setPersonProperties).toHaveBeenCalledExactlyOnceWith(
      EUR_PROPERTIES,
    );
  });
});
