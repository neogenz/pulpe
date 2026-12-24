import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { createClient, type Session } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { PostHogService } from '../analytics/posthog';
import { ApplicationConfiguration } from '../config/application-configuration';
import { ClientKeyService } from '../encryption/client-key.service';
import { StorageService, STORAGE_KEYS } from '../storage';
import { AuthSessionService } from './auth-session.service';
import { AuthStore } from './auth-store';
import { SUPABASE_CLIENT_FACTORY } from './supabase-client-factory';

const SESSION_KEY = 'sb-test-auth-token';
const PIN_KEY = 'ab'.repeat(32);

const session = {
  access_token: 'token',
  refresh_token: 'refresh',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  token_type: 'bearer',
  user: { id: 'user-123', app_metadata: {}, user_metadata: {} },
} as unknown as Session;

/** What a sign-out leaves in the browser, with the real auth-js client. */
describe('sign-out', () => {
  let answer: () => Promise<Response>;
  const postHog = { captureEvent: vi.fn(), reset: vi.fn() };

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    postHog.reset.mockReset();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: PostHogService, useValue: postHog },
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: ApplicationConfiguration,
          useValue: {
            supabaseUrl: signal('https://test.supabase.co'),
            supabaseAnonKey: signal('anon-key'),
          },
        },
        {
          provide: SUPABASE_CLIENT_FACTORY,
          useValue: (url: string, key: string) =>
            createClient(url, key, {
              auth: { autoRefreshToken: false },
              global: { fetch: () => answer() },
            }),
        },
      ],
    });

    await TestBed.inject(AuthSessionService).initializeAuthState();
    TestBed.inject(ClientKeyService).setDirectKey(PIN_KEY);
    TestBed.inject(StorageService).set(
      STORAGE_KEYS.FIRST_TRANSACTION_RECORDED,
      true,
    );
    expect(TestBed.inject(AuthStore).isAuthenticated()).toBe(true);
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it.each<[string, () => Promise<Response>]>([
    ['confirms', async () => new Response(null, { status: 204 })],
    ['is down', async () => Response.json({}, { status: 500 })],
    ['is out of reach', () => Promise.reject(new TypeError('offline'))],
  ])(
    'should leave nothing of the account when the server %s',
    async (_server, respond) => {
      answer = respond;

      await TestBed.inject(AuthSessionService).signOut('user_initiated');

      expect(TestBed.inject(AuthStore).isAuthenticated()).toBe(false);
      expect(TestBed.inject(ClientKeyService).hasClientKey()).toBe(false);
      expect(postHog.reset).toHaveBeenCalledOnce();
      expect(Object.keys(localStorage)).toEqual([]);
      expect(Object.keys(sessionStorage)).toEqual([]);
    },
  );

  it('should clear the rest when one part refuses', async () => {
    answer = async () => new Response(null, { status: 204 });
    postHog.reset.mockImplementation(() => {
      throw new Error('PostHog unavailable');
    });

    await TestBed.inject(AuthSessionService).signOut('user_initiated');

    expect(Object.keys(localStorage)).toEqual([]);
    expect(Object.keys(sessionStorage)).toEqual([]);
  });
});
