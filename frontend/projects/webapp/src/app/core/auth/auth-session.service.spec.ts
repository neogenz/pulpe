import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
  type Mock,
} from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import {
  AuthRetryableFetchError,
  type AuthChangeEvent,
  type Session,
  type User,
} from '@supabase/supabase-js';
import { Router } from '@angular/router';
import { AuthSessionService } from './auth-session.service';
import { AuthStore, type AuthSessionState } from './auth-store';
import { ApplicationConfiguration } from '../config/application-configuration';
import { Logger } from '../logging/logger';
import { AuthErrorLocalizer } from './auth-error-localizer';
import { type E2EWindow } from './e2e-window';
import { OPEN_LOGIN_PAGE } from './open-login-page';
import { SUPABASE_CLIENT_FACTORY } from './supabase-client-factory';
import { PostHogService } from '../analytics/posthog';
import { ClientKeyService } from '../encryption/client-key.service';
import { StorageService } from '../storage/storage.service';
import { ROUTES } from '@core/routing/routes-constants';
import {
  createMockSupabaseClient,
  type MockSupabaseClient,
} from '../testing/test-utils';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';

const buildJwt = (payload: Record<string, unknown>): string => {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.signature`;
};

describe('AuthSessionService', () => {
  let service: AuthSessionService;
  let mockAuthStore: {
    set: Mock;
    user: () => User | null;
    isAuthenticated: () => boolean;
  };
  let mockConfig: Partial<ApplicationConfiguration>;
  let supabaseUrlSignal: ReturnType<typeof signal<string>>;
  let mockLogger: {
    info: Mock;
    warn: Mock;
    error: Mock;
    debug: Mock;
  };
  let mockErrorLocalizer: {
    localizeError: Mock;
    localizeAuthError: Mock;
  };
  let mockSupabaseClient: MockSupabaseClient;
  let mockClientKey: { clearPreservingDeviceTrust: Mock };
  let mockStorage: { clearAllUserData: Mock };
  let openLoginPage: Mock;
  let mockPostHog: { captureEvent: Mock; reset: Mock };
  let mockRouter: { navigate: Mock };
  let mockUserSignal: ReturnType<typeof signal<User | null>>;

  const mockSession: Session = {
    access_token: 'test-token',
    refresh_token: 'test-refresh',
    expires_in: 3600,
    expires_at: Date.now() / 1000 + 3600,
    token_type: 'bearer',
    user: {
      id: 'user-123',
      aud: 'authenticated',
      role: 'authenticated',
      email: 'test@example.com',
      email_confirmed_at: new Date().toISOString(),
      phone: '',
      confirmed_at: new Date().toISOString(),
      last_sign_in_at: new Date().toISOString(),
      app_metadata: {},
      user_metadata: {},
      identities: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      is_anonymous: false,
    },
  };

  beforeEach(() => {
    delete (window as E2EWindow).__E2E_AUTH_BYPASS__;
    delete (window as E2EWindow).__E2E_MOCK_AUTH_STATE__;

    mockUserSignal = signal<User | null>(null);

    let phase = 'booting';
    mockAuthStore = {
      set: vi.fn((state: AuthSessionState) => {
        phase = state.phase;
      }),
      user: mockUserSignal.asReadonly(),
      isAuthenticated: () => phase === 'authenticated',
    };

    supabaseUrlSignal = signal('https://test.supabase.co');
    mockConfig = {
      supabaseUrl: supabaseUrlSignal,
      supabaseAnonKey: signal('test-key'),
    };

    mockLogger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };

    mockErrorLocalizer = {
      localizeError: vi.fn().mockReturnValue('Erreur localisée'),
      localizeAuthError: vi.fn().mockReturnValue('Erreur localisée'),
    };

    mockClientKey = { clearPreservingDeviceTrust: vi.fn() };
    mockStorage = { clearAllUserData: vi.fn() };
    openLoginPage = vi.fn();
    mockPostHog = { captureEvent: vi.fn(), reset: vi.fn() };
    mockRouter = { navigate: vi.fn() };
    mockSupabaseClient = createMockSupabaseClient();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        AuthSessionService,
        { provide: AuthStore, useValue: mockAuthStore },
        { provide: ApplicationConfiguration, useValue: mockConfig },
        { provide: Logger, useValue: mockLogger },
        { provide: AuthErrorLocalizer, useValue: mockErrorLocalizer },
        { provide: ClientKeyService, useValue: mockClientKey },
        { provide: StorageService, useValue: mockStorage },
        { provide: OPEN_LOGIN_PAGE, useValue: openLoginPage },
        { provide: PostHogService, useValue: mockPostHog },
        { provide: Router, useValue: mockRouter },
        {
          provide: SUPABASE_CLIENT_FACTORY,
          useValue: () => mockSupabaseClient,
        },
      ],
    });

    service = TestBed.inject(AuthSessionService);
  });

  afterEach(() => {
    delete (window as E2EWindow).__E2E_AUTH_BYPASS__;
    delete (window as E2EWindow).__E2E_MOCK_AUTH_STATE__;
    vi.clearAllMocks();
  });

  const expectAccountDataCleared = (times = 1) => {
    expect(mockClientKey.clearPreservingDeviceTrust).toHaveBeenCalledTimes(
      times,
    );
    expect(mockPostHog.reset).toHaveBeenCalledTimes(times);
    expect(mockStorage.clearAllUserData).toHaveBeenCalledTimes(times);
  };

  const captureAuthStateChangeCallback = (
    client: MockSupabaseClient,
  ): ((event: AuthChangeEvent, session: Session | null) => void) => {
    let captured: (
      event: AuthChangeEvent,
      session: Session | null,
    ) => void = () => undefined;
    client.auth.onAuthStateChange.mockImplementation(
      (callback: (event: AuthChangeEvent, session: Session | null) => void) => {
        captured = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    );
    return (event, session) => captured(event, session);
  };

  it('should throw error if getClient called before initialization', () => {
    expect(() => service.getClient()).toThrow(
      'Supabase client not initialized',
    );
  });

  it('should initialize Supabase client and load session', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });

    await service.initializeAuthState();

    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'authenticated',
      session: mockSession,
    });
    expect(mockSupabaseClient.auth.onAuthStateChange).toHaveBeenCalled();
  });

  it('should start signed out when no session is restored', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });

    await service.initializeAuthState();

    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'unauthenticated',
    });
  });

  it('should not reinitialize if already initialized', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });

    await service.initializeAuthState();

    mockAuthStore.set.mockClear();
    mockSupabaseClient.auth.onAuthStateChange.mockClear();
    vi.mocked(mockLogger.debug)!.mockClear();

    await service.initializeAuthState();

    expect(mockLogger.debug).toHaveBeenCalledWith(
      'Auth already initialized, skipping',
    );
    expect(mockAuthStore.set).not.toHaveBeenCalled();
    expect(mockSupabaseClient.auth.onAuthStateChange).not.toHaveBeenCalled();
  });

  it.each([
    ['open the login page with the reason and date', true],
    ['stay on the login page, which shows the message itself,', false],
  ])(
    'should %s when the account is scheduled for deletion',
    async (_what, signedIn) => {
      const deletionDate = '2026-02-26T00:00:00Z';
      const sessionWithDeletion: Session = {
        ...mockSession,
        user: {
          ...mockSession.user,
          app_metadata: { scheduledDeletionAt: deletionDate },
        },
      };

      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: signedIn ? mockSession : null },
        error: null,
      });
      mockSupabaseClient.auth.signOut.mockResolvedValue({ error: null });

      const callback = captureAuthStateChangeCallback(mockSupabaseClient);

      await service.initializeAuthState();

      callback('SIGNED_IN', sessionWithDeletion);

      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(mockLogger.warn).toHaveBeenCalledWith(
        'User account scheduled for deletion detected, signing out',
        { userId: sessionWithDeletion.user.id },
      );
      const queryParams = { reason: 'scheduled-deletion', date: deletionDate };
      if (signedIn) {
        expect(openLoginPage).toHaveBeenCalledExactlyOnceWith(queryParams);
        expect(mockRouter.navigate).not.toHaveBeenCalled();
      } else {
        expect(mockRouter.navigate).toHaveBeenCalledExactlyOnceWith(
          ['/', ROUTES.LOGIN],
          { queryParams },
        );
        expect(openLoginPage).not.toHaveBeenCalled();
      }
    },
  );

  it('should ignore user_metadata scheduledDeletionAt on SIGNED_IN', async () => {
    const clientOwnedDeletion: Session = {
      ...mockSession,
      user: {
        ...mockSession.user,
        app_metadata: {},
        user_metadata: {
          scheduledDeletionAt: '2020-01-01T00:00:00.000Z',
        },
      },
    };
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    const callback = captureAuthStateChangeCallback(mockSupabaseClient);

    await service.initializeAuthState();
    mockAuthStore.set.mockClear();
    callback('SIGNED_IN', clientOwnedDeletion);

    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'authenticated',
      session: clientOwnedDeletion,
    });
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('should update auth state on SIGNED_IN event', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    const callback = captureAuthStateChangeCallback(mockSupabaseClient);

    await service.initializeAuthState();
    mockAuthStore.set.mockClear();
    vi.mocked(mockLogger.debug)!.mockClear();

    callback('SIGNED_IN', mockSession);

    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'authenticated',
      session: mockSession,
    });
    expect(mockLogger.debug).toHaveBeenCalledWith('Auth event:', {
      event: 'SIGNED_IN',
      session: mockSession.user.id,
    });
  });

  it('should update auth state on TOKEN_REFRESHED event', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    const callback = captureAuthStateChangeCallback(mockSupabaseClient);

    await service.initializeAuthState();
    mockAuthStore.set.mockClear();
    vi.mocked(mockLogger.debug)!.mockClear();

    callback('TOKEN_REFRESHED', mockSession);

    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'authenticated',
      session: mockSession,
    });
  });

  describe('when the session ends without this tab signing out', () => {
    let callback: (event: AuthChangeEvent, session: Session | null) => void;

    async function startWith(session: Session | null) {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session },
        error: null,
      });
      callback = captureAuthStateChangeCallback(mockSupabaseClient);
      await service.initializeAuthState();
      mockAuthStore.set.mockClear();
    }

    it('should clear the account and open the login page', async () => {
      await startWith(mockSession);

      callback('SIGNED_OUT', null);

      expect(mockAuthStore.set).toHaveBeenCalledExactlyOnceWith({
        phase: 'unauthenticated',
      });
      expectAccountDataCleared();
      expect(openLoginPage).toHaveBeenCalledExactlyOnceWith(undefined);
      expect(
        mockStorage.clearAllUserData.mock.invocationCallOrder[0],
      ).toBeLessThan(openLoginPage.mock.invocationCallOrder[0]);
    });

    it('should say the session expired when its refresh was refused', async () => {
      await startWith(mockSession);
      mockSupabaseClient.auth.refreshSession.mockImplementation(async () => {
        await Promise.resolve();
        callback('SIGNED_OUT', null);
        return { data: { session: null }, error: new Error('refused') };
      });

      expect(await service.refreshSession()).toBe(false);

      expectAccountDataCleared();
      expect(openLoginPage).toHaveBeenCalledExactlyOnceWith({
        reason: 'session_expired',
      });
    });

    it('should leave a signed-out tab alone', async () => {
      await startWith(null);

      callback('SIGNED_OUT', null);

      expectAccountDataCleared(0);
      expect(openLoginPage).not.toHaveBeenCalled();
    });

    it('should leave the navigation to the caller of signOut', async () => {
      await startWith(mockSession);
      mockSupabaseClient.auth.signOut.mockImplementation(async () => {
        await Promise.resolve();
        callback('SIGNED_OUT', null);
        return { error: null };
      });

      await service.signOut('user_initiated');

      expectAccountDataCleared();
      expect(openLoginPage).not.toHaveBeenCalled();
    });
  });

  it('should update auth state on USER_UPDATED event', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    const callback = captureAuthStateChangeCallback(mockSupabaseClient);

    await service.initializeAuthState();
    mockAuthStore.set.mockClear();

    callback('USER_UPDATED', mockSession);

    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'authenticated',
      session: mockSession,
    });
  });

  describe('refresh deduplication', () => {
    it('should deduplicate concurrent refreshSession calls', async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: mockSession },
        error: null,
      });
      mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      });
      mockSupabaseClient.auth.refreshSession.mockResolvedValue({
        data: { session: mockSession, user: mockSession.user },
        error: null,
      });

      await service.initializeAuthState();

      const [r1, r2, r3] = await Promise.all([
        service.refreshSession(),
        service.refreshSession(),
        service.refreshSession(),
      ]);

      expect(r1).toBe(true);
      expect(r2).toBe(true);
      expect(r3).toBe(true);
      expect(mockSupabaseClient.auth.refreshSession).toHaveBeenCalledTimes(1);
    });
  });

  it('should handle session load error during initialization', async () => {
    const error = new Error('Session load failed');
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: null },
      error,
    });

    await service.initializeAuthState();

    expect(mockLogger.error).toHaveBeenCalledWith(
      'Erreur lors de la récupération de la session:',
      error,
    );
    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'unauthenticated',
    });
  });

  it('should handle E2E bypass mode', async () => {
    const mockE2EState = {
      user: mockSession.user,
      session: mockSession,
      isLoading: false,
      isAuthenticated: true,
    };

    (window as E2EWindow).__E2E_AUTH_BYPASS__ = true;
    (window as E2EWindow).__E2E_MOCK_AUTH_STATE__ = mockE2EState;

    await service.initializeAuthState();

    expect(mockLogger.debug).toHaveBeenCalledWith(
      '🎭 Mode test E2E détecté, utilisation des mocks auth',
    );
    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'authenticated',
      session: mockSession,
    });
    expect(mockSupabaseClient.auth.getSession).not.toHaveBeenCalled();
  });

  it('should refresh session successfully', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockSupabaseClient.auth.refreshSession.mockResolvedValue({
      data: { session: mockSession, user: mockSession.user },
      error: null,
    });

    await service.initializeAuthState();

    const result = await service.refreshSession();

    expect(result).toBe(true);
  });

  it('should return false when refreshSession fails', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });

    await service.initializeAuthState();

    mockSupabaseClient.auth.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error: new Error('Refresh failed'),
    });

    const result = await service.refreshSession();

    expect(result).toBe(false);
    expect(mockLogger.error).toHaveBeenCalled();
  });

  it('should reject when refreshSession fails transiently', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    await service.initializeAuthState();

    const error = new AuthRetryableFetchError('Network unavailable', 0);
    mockSupabaseClient.auth.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error,
    });

    await expect(service.refreshSession()).rejects.toBe(error);
    expect(mockLogger.error).not.toHaveBeenCalled();
  });

  describe('setSession', () => {
    const validJwt = buildJwt({
      sub: 'user-123',
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    beforeEach(async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: mockSession },
        error: null,
      });
      mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      });
      await service.initializeAuthState();
      mockAuthStore.set.mockClear();
    });

    it('should set session successfully with valid JWT', async () => {
      mockSupabaseClient.auth.setSession.mockResolvedValue({
        data: { session: mockSession, user: mockSession.user },
        error: null,
      });

      const result = await service.setSession({
        access_token: validJwt,
        refresh_token: 'test-refresh',
      });

      expect(result).toEqual({ success: true });
      expect(mockAuthStore.set).toHaveBeenCalledWith({
        phase: 'authenticated',
        session: mockSession,
      });
      expect(mockLogger.info).toHaveBeenCalledWith('Applying session', {
        userId: 'user-123',
      });
    });

    it('should reject malformed access token without calling Supabase', async () => {
      const result = await service.setSession({
        access_token: 'not-a-jwt',
        refresh_token: 'test-refresh',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(mockSupabaseClient.auth.setSession).not.toHaveBeenCalled();
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'setSession rejected: malformed access token',
      );
    });

    it('should reject expired access token without calling Supabase', async () => {
      const expiredJwt = buildJwt({
        sub: 'user-123',
        exp: Math.floor(Date.now() / 1000) - 60,
      });

      const result = await service.setSession({
        access_token: expiredJwt,
        refresh_token: 'test-refresh',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(mockSupabaseClient.auth.setSession).not.toHaveBeenCalled();
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'setSession rejected: access token expired',
      );
    });

    it('should return localized error when Supabase setSession fails', async () => {
      const error: Error = { message: 'Invalid session' } as Error;
      mockSupabaseClient.auth.setSession.mockResolvedValue({
        data: { session: null, user: null },
        error,
      });

      const result = await service.setSession({
        access_token: validJwt,
        refresh_token: 'test-refresh',
      });

      expect(result).toEqual({
        success: false,
        error: 'Erreur localisée',
      });
      expect(mockErrorLocalizer.localizeAuthError).toHaveBeenCalledWith(error);
    });

    it('should return failure when Supabase returns no session without error', async () => {
      mockSupabaseClient.auth.setSession.mockResolvedValue({
        data: { session: null, user: null },
        error: null,
      });

      const result = await service.setSession({
        access_token: validJwt,
        refresh_token: 'test-refresh',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(mockAuthStore.set).toHaveBeenCalledWith({
        phase: 'unauthenticated',
      });
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'setSession returned no session without error',
      );
    });

    it('should handle unexpected error in setSession', async () => {
      mockSupabaseClient.auth.setSession.mockRejectedValue(
        new Error('Unexpected error'),
      );

      const result = await service.setSession({
        access_token: validJwt,
        refresh_token: 'test-refresh',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Error setting session:',
        expect.any(Error),
      );
    });
  });

  it('should sign out and update state with explicit cleanup', async () => {
    mockUserSignal.set(mockSession.user);
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockSupabaseClient.auth.signOut.mockResolvedValue({ error: null });

    await service.initializeAuthState();
    mockAuthStore.set.mockClear();

    await service.signOut('user_initiated');

    expect(mockSupabaseClient.auth.signOut).toHaveBeenCalledWith({
      scope: 'local',
    });
    expect(mockPostHog.captureEvent).toHaveBeenCalledWith('logout_completed', {
      source: 'user_initiated',
    });
    expect(mockPostHog.captureEvent.mock.invocationCallOrder[0]).toBeLessThan(
      mockSupabaseClient.auth.signOut.mock.invocationCallOrder[0],
    );
    expect(mockPostHog.captureEvent.mock.invocationCallOrder[0]).toBeLessThan(
      mockPostHog.reset.mock.invocationCallOrder[0],
    );
    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'unauthenticated',
    });
    expectAccountDataCleared();
  });

  it('should sign out and clear local auth state when logout tracking throws', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockSupabaseClient.auth.signOut.mockResolvedValue({ error: null });
    await service.initializeAuthState();

    const error = new Error('PostHog unavailable');
    mockPostHog.captureEvent.mockImplementationOnce(() => {
      throw error;
    });

    await service.signOut('user_initiated');

    expect(mockLogger.error).toHaveBeenCalledWith(
      'Erreur inattendue lors du tracking de déconnexion:',
      error,
    );
    expect(mockSupabaseClient.auth.signOut).toHaveBeenCalledWith({
      scope: 'local',
    });
    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'unauthenticated',
    });
    expectAccountDataCleared();
  });

  it('should not track logout without an initialized Supabase client', async () => {
    await service.signOut('user_initiated');

    expect(mockPostHog.captureEvent).not.toHaveBeenCalled();
    expectAccountDataCleared();
  });

  it('should sign out in E2E mode and apply unauthenticated state', async () => {
    const mockE2EState = {
      user: mockSession.user,
      session: mockSession,
      isLoading: false,
      isAuthenticated: true,
    };

    (window as E2EWindow).__E2E_AUTH_BYPASS__ = true;
    (window as E2EWindow).__E2E_MOCK_AUTH_STATE__ = mockE2EState;

    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });

    await service.initializeAuthState();
    mockUserSignal.set(mockSession.user);
    mockAuthStore.set.mockClear();
    mockLogger.info.mockClear();

    await service.signOut('user_initiated');

    expect(mockLogger.debug).toHaveBeenCalledWith(
      '🎭 Mode test E2E: Simulation du logout',
    );
    expect(mockAuthStore.set).toHaveBeenCalledWith({
      phase: 'unauthenticated',
    });
    expect(mockSupabaseClient.auth.signOut).not.toHaveBeenCalled();
    expect(mockPostHog.captureEvent).not.toHaveBeenCalled();
    expectAccountDataCleared();
  });

  it('should cleanup auth subscription via DestroyRef on destruction', async () => {
    const unsubscribeMock = vi.fn();
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: unsubscribeMock } },
    });

    await service.initializeAuthState();

    TestBed.resetTestingModule();

    expect(unsubscribeMock).toHaveBeenCalled();
  });

  it('should prevent concurrent initialization race condition', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });

    const [, ,] = await Promise.all([
      service.initializeAuthState(),
      service.initializeAuthState(),
      service.initializeAuthState(),
    ]);

    expect(mockSupabaseClient.auth.getSession).toHaveBeenCalledTimes(1);
    expect(mockSupabaseClient.auth.onAuthStateChange).toHaveBeenCalledTimes(1);
  });

  it('should retry initialization after a failed attempt', async () => {
    supabaseUrlSignal.set('');

    await expect(service.initializeAuthState()).rejects.toThrow(
      'Configuration Supabase manquante après initialisation',
    );

    supabaseUrlSignal.set('https://test.supabase.co');
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: mockSession },
      error: null,
    });
    mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });

    await service.initializeAuthState();

    expect(mockSupabaseClient.auth.getSession).toHaveBeenCalledTimes(1);
  });

  describe('signOut deduplication', () => {
    beforeEach(async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: mockSession },
        error: null,
      });
      mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      });
      await service.initializeAuthState();
    });

    it('should deduplicate concurrent signOut calls', async () => {
      let resolveSignOut!: (value: { error: null }) => void;
      mockSupabaseClient.auth.signOut.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveSignOut = resolve;
          }),
      );

      const pendingSignOuts = Promise.all([
        service.signOut('user_initiated'),
        service.signOut('user_initiated'),
        service.signOut('user_initiated'),
      ]);
      resolveSignOut({ error: null });
      await pendingSignOuts;

      expect(mockSupabaseClient.auth.signOut).toHaveBeenCalledTimes(1);
      expectAccountDataCleared();
    });

    it('should allow a new signOut after the previous one completed', async () => {
      mockSupabaseClient.auth.signOut.mockResolvedValue({ error: null });

      await service.signOut('user_initiated');
      await service.signOut('user_initiated');

      expect(mockSupabaseClient.auth.signOut).toHaveBeenCalledTimes(2);
    });
  });

  describe('verifyPassword', () => {
    beforeEach(async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: mockSession },
        error: null,
      });
      mockSupabaseClient.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      });
      await service.initializeAuthState();
      mockUserSignal.set(mockSession.user);
    });

    it('should verify password successfully', async () => {
      mockSupabaseClient.auth.signInWithPassword.mockResolvedValue({
        data: { session: mockSession, user: mockSession.user },
        error: null,
      });

      const result = await service.verifyPassword('correct-password');

      expect(result).toEqual({ success: true });
      expect(mockSupabaseClient.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'correct-password',
      });
    });

    it('should return error when password is incorrect', async () => {
      mockSupabaseClient.auth.signInWithPassword.mockResolvedValue({
        data: { session: null, user: null },
        error: new Error('Invalid login credentials'),
      });

      const result = await service.verifyPassword('wrong-password');

      expect(result).toEqual({
        success: false,
        error: 'Erreur localisée',
      });
    });

    it('should return error when user is not connected', async () => {
      mockUserSignal.set(null);

      const result = await service.verifyPassword('some-password');

      expect(result).toEqual({
        success: false,
        error: 'Utilisateur non connecté',
      });
      expect(mockSupabaseClient.auth.signInWithPassword).not.toHaveBeenCalled();
    });
  });
});
