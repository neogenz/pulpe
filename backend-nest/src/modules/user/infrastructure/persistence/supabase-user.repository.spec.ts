import { describe, it, expect, beforeEach, afterEach, mock } from 'bun:test';
import { Test, type TestingModule } from '@nestjs/testing';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { BusinessException } from '@common/exceptions/business.exception';
import { SupabaseUserRepository } from './supabase-user.repository';

interface MockUserMetadata {
  firstName?: string;
  lastName?: string;
  payDayOfMonth?: number | null;
  currency?: string;
  showCurrencySelector?: boolean;
  locale?: string;
  scheduledDeletionAt?: string;
}

function buildAuthenticatedClient(
  metadata: MockUserMetadata,
  userOverrides: Partial<{ id: string; email: string }> = {},
  appMetadata: unknown = {},
  localePreference: {
    persistedLocale?: string | null;
    readError?: Error;
    upsertError?: Error;
  } = {},
) {
  let upsertedLocale: string | undefined;
  const localeQuery = {
    select: mock(() => localeQuery),
    eq: mock(() => localeQuery),
    maybeSingle: mock(() =>
      Promise.resolve({
        data:
          localePreference.persistedLocale == null
            ? null
            : { locale: localePreference.persistedLocale },
        error: localePreference.readError ?? null,
      }),
    ),
    upsert: mock((row: { user_id: string; locale: string }) => {
      upsertedLocale = row.locale;
      return localeQuery;
    }),
    single: mock(() =>
      Promise.resolve({
        data: localePreference.upsertError ? null : { locale: upsertedLocale },
        error: localePreference.upsertError ?? null,
      }),
    ),
  };

  return {
    auth: {
      getUser: mock(() =>
        Promise.resolve({
          data: {
            user: {
              id: userOverrides.id ?? 'user-1',
              email: userOverrides.email ?? 'test@example.com',
              app_metadata: appMetadata,
              user_metadata: metadata,
            },
          },
          error: null,
        }),
      ),
    },
    from: mock(() => localeQuery),
    localeQuery,
  };
}

function buildServiceRoleClient() {
  const updateUserById = mock(
    (
      _userId: string,
      payload: {
        user_metadata?: MockUserMetadata;
        app_metadata?: Record<string, unknown>;
      },
    ): Promise<{
      data: {
        user: {
          id: string;
          user_metadata: MockUserMetadata;
          app_metadata: Record<string, unknown>;
        };
      };
      error: null;
    }> =>
      Promise.resolve({
        data: {
          user: {
            id: _userId,
            user_metadata: payload.user_metadata ?? {},
            app_metadata: payload.app_metadata ?? {},
          },
        },
        error: null,
      }),
  );

  const signOut = mock(() => Promise.resolve({ error: null }));

  return {
    auth: { admin: { updateUserById, signOut } },
    updateUserById,
    signOut,
  };
}

const COMPTE_COURANT_ID = '11111111-1111-4111-8111-111111111111';
const REVOLUT_ID = '22222222-2222-4222-8222-222222222222';

/**
 * Routes `user_default_account` and `asset` to their own queries; every other
 * table keeps the locale query. `activeAssetIds` are the caller's assets that
 * RLS shows and that are not archived.
 */
function withDefaultAccountTables(
  client: ReturnType<typeof buildAuthenticatedClient>,
  stored: string | null,
  activeAssetIds: string[] = [],
  separatedAssetIds: string[] = [],
) {
  let assetId: string | undefined;
  const defaultQuery = {
    select: mock(() => defaultQuery),
    eq: mock(() => defaultQuery),
    maybeSingle: mock(() =>
      Promise.resolve({
        data: stored === null ? null : { asset_id: stored },
        error: null,
      }),
    ),
    upsert: mock(() => Promise.resolve({ error: null })),
    delete: mock(() => defaultQuery),
    then: (resolve: (value: { error: null }) => void) =>
      resolve({ error: null }),
  };
  const assetQuery = {
    select: mock(() => assetQuery),
    eq: mock((column: string, value: string) => {
      if (column === 'id') assetId = value;
      return assetQuery;
    }),
    is: mock(() => assetQuery),
    maybeSingle: mock(() =>
      Promise.resolve({
        data:
          assetId && activeAssetIds.includes(assetId)
            ? {
                id: assetId,
                direction: 'own',
                archived_at: null,
                separated_from_budget: separatedAssetIds.includes(assetId),
              }
            : null,
        error: null,
      }),
    ),
  };
  client.from = mock((table: string) => {
    if (table === 'user_default_account') return defaultQuery;
    if (table === 'asset') return assetQuery;
    return client.localeQuery;
  }) as unknown as typeof client.from;
  return { defaultQuery, assetQuery };
}

describe('SupabaseUserRepository', () => {
  let repo: SupabaseUserRepository;
  let authenticatedProvider: AuthenticatedSupabaseProvider;
  let supabaseService: SupabaseService;
  let mockLogger: {
    info: ReturnType<typeof mock>;
    warn: ReturnType<typeof mock>;
  };

  beforeEach(async () => {
    mockLogger = { info: mock(() => {}), warn: mock(() => {}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SupabaseUserRepository,
        {
          provide: AuthenticatedSupabaseProvider,
          useValue: { client: undefined as any, user: { id: 'user-1' } },
        },
        {
          provide: SupabaseService,
          useValue: { getServiceRoleClient: mock(() => ({})) },
        },
        {
          provide: `INFO_LOGGER:${SupabaseUserRepository.name}`,
          useValue: mockLogger,
        },
      ],
    }).compile();

    repo = module.get(SupabaseUserRepository);
    authenticatedProvider = module.get(AuthenticatedSupabaseProvider);
    supabaseService = module.get(SupabaseService);
  });

  describe('updateProfile', () => {
    // Real SDK clients built by the real SupabaseService; only the network is
    // stubbed. A mocked `auth.updateUser()` hid that the JWT-header client has
    // no SDK session and fails before any request.
    const USER_ID = '11111111-1111-4111-8111-111111111111';
    const realFetch = globalThis.fetch;
    let requests: {
      method: string;
      url: string;
      authorization: string | null;
      body: unknown;
    }[];
    let adminResponse: () => Response;

    beforeEach(() => {
      requests = [];
      adminResponse = () =>
        Response.json({
          id: USER_ID,
          email: 'jane@example.com',
          app_metadata: { provider: 'email' },
          user_metadata: {
            firstName: 'Jane',
            lastName: 'Doe',
            currency: 'EUR',
          },
        });
      globalThis.fetch = (async (
        input: RequestInfo | URL,
        init?: RequestInit,
      ) => {
        requests.push({
          method: init?.method ?? 'GET',
          url: String(input),
          authorization: new Headers(init?.headers).get('Authorization'),
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
        return adminResponse();
      }) as typeof fetch;

      const realService = new SupabaseService({
        get: (key: string) =>
          ({
            SUPABASE_URL: 'http://supabase.test',
            SUPABASE_ANON_KEY: 'anon-key',
            SUPABASE_SERVICE_ROLE_KEY: 'service-key',
          })[key],
      } as never);
      const jwtClient = realService.createAuthenticatedClient('user-jwt');
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => jwtClient,
      });
      supabaseService.getServiceRoleClient = () =>
        realService.getServiceRoleClient();
    });

    afterEach(() => {
      globalThis.fetch = realFetch;
    });

    it('updates the authenticated user without an SDK session or refresh token', async () => {
      const result = await repo.updateProfile(USER_ID, {
        firstName: 'Jane',
        lastName: 'Doe',
      });

      expect(result).toEqual({
        id: USER_ID,
        email: 'jane@example.com',
        firstName: 'Jane',
        lastName: 'Doe',
      });
      expect(requests).toEqual([
        {
          method: 'PUT',
          url: `http://supabase.test/auth/v1/admin/users/${USER_ID}`,
          authorization: 'Bearer service-key',
          body: { user_metadata: { firstName: 'Jane', lastName: 'Doe' } },
        },
      ]);
    });

    it('keeps the Supabase error as cause when the write fails', async () => {
      adminResponse = () =>
        Response.json(
          { code: 500, error_code: 'unexpected_failure', msg: 'db down' },
          { status: 500 },
        );

      const error = await repo
        .updateProfile(USER_ID, { firstName: 'Jane', lastName: 'Doe' })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BusinessException);
      expect((error as BusinessException).cause).toMatchObject({
        name: 'AuthApiError',
        status: 500,
        message: 'db down',
      });
    });
  });

  describe('findSettings', () => {
    it('returns settings with locale from the dedicated preference table', async () => {
      const client = buildAuthenticatedClient(
        {
          payDayOfMonth: 15,
          currency: 'EUR',
          showCurrencySelector: true,
          locale: 'de',
        },
        {},
        {},
        { persistedLocale: 'it' },
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      const result = await repo.findSettings();

      expect(result).toEqual({
        payDayOfMonth: 15,
        currency: 'EUR',
        showCurrencySelector: true,
        locale: 'it',
        defaultAccountId: null,
      });
      expect(client.from).toHaveBeenCalledWith('user_locale_preference');
    });

    it('returns the stored default account', async () => {
      const client = buildAuthenticatedClient({});
      const { defaultQuery } = withDefaultAccountTables(
        client,
        COMPTE_COURANT_ID,
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      const result = await repo.findSettings();

      expect(result.defaultAccountId).toBe(COMPTE_COURANT_ID);
      expect(defaultQuery.eq).toHaveBeenCalledWith('user_id', 'user-1');
    });

    it('falls back to CHF when currency is invalid', async () => {
      const client = buildAuthenticatedClient({ currency: 'XYZ' });
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      const result = await repo.findSettings();

      expect(result.currency).toBe('CHF');
      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it('ignores a persisted locale that is not supported', async () => {
      const client = buildAuthenticatedClient(
        {},
        {},
        {},
        {
          persistedLocale: 'es',
        },
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      const result = await repo.findSettings();

      expect(result.locale).toBeUndefined();
      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it('uses legacy metadata only when no preference row exists', async () => {
      const client = buildAuthenticatedClient({ locale: 'de' });
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      const result = await repo.findSettings();

      expect(result.locale).toBe('de');
    });

    it('throws BusinessException when the locale query fails', async () => {
      const client = buildAuthenticatedClient(
        {},
        {},
        {},
        {
          readError: new Error('query failure'),
        },
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      await expect(repo.findSettings()).rejects.toBeInstanceOf(
        BusinessException,
      );
    });

    it('returns null payDayOfMonth and default currency when metadata is missing', async () => {
      const client = buildAuthenticatedClient({});
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      const result = await repo.findSettings();

      expect(result).toEqual({
        payDayOfMonth: null,
        currency: 'CHF',
        showCurrencySelector: false,
        defaultAccountId: null,
      });
      expect(mockLogger.warn).not.toHaveBeenCalled();
    });
  });

  describe('updateSettings', () => {
    // CA28: the setting is written and read back through the same route.
    it('stores an active asset of the caller as default account', async () => {
      const client = buildAuthenticatedClient({});
      const { defaultQuery } = withDefaultAccountTables(client, null, [
        COMPTE_COURANT_ID,
      ]);
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      const result = await repo.updateSettings('user-1', {
        defaultAccountId: COMPTE_COURANT_ID,
      });

      expect(defaultQuery.upsert).toHaveBeenCalledWith(
        { user_id: 'user-1', asset_id: COMPTE_COURANT_ID },
        { onConflict: 'user_id' },
      );
      expect(serviceRole.updateUserById).not.toHaveBeenCalled();
      expect(result.defaultAccountId).toBe(COMPTE_COURANT_ID);
    });

    // CA33: switching the default only rewrites the setting row.
    it('replaces the default account by another active asset', async () => {
      const client = buildAuthenticatedClient({});
      const { defaultQuery } = withDefaultAccountTables(
        client,
        COMPTE_COURANT_ID,
        [COMPTE_COURANT_ID, REVOLUT_ID],
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      const result = await repo.updateSettings('user-1', {
        defaultAccountId: REVOLUT_ID,
      });

      expect(result.defaultAccountId).toBe(REVOLUT_ID);
      expect(client.from).not.toHaveBeenCalledWith('budget_line');
      expect(client.from).not.toHaveBeenCalledWith('transaction');
      expect(defaultQuery.upsert).toHaveBeenCalledTimes(1);
    });

    it('refuses an archived or foreign asset with a 404 and writes nothing', async () => {
      const client = buildAuthenticatedClient({});
      const { defaultQuery, assetQuery } = withDefaultAccountTables(
        client,
        COMPTE_COURANT_ID,
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      const promise = repo.updateSettings('user-1', {
        defaultAccountId: REVOLUT_ID,
      });

      await expect(promise).rejects.toMatchObject({
        code: 'ERR_ASSET_NOT_FOUND',
      });
      expect(assetQuery.is).toHaveBeenCalledWith('archived_at', null);
      expect(defaultQuery.upsert).not.toHaveBeenCalled();
    });

    // CA5: a separated account is refused, whatever the app that sends it.
    it('refuses a separated account with a 400 and keeps the setting', async () => {
      const client = buildAuthenticatedClient({});
      const { defaultQuery } = withDefaultAccountTables(
        client,
        COMPTE_COURANT_ID,
        [COMPTE_COURANT_ID, REVOLUT_ID],
        [REVOLUT_ID],
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      const promise = repo.updateSettings('user-1', {
        defaultAccountId: REVOLUT_ID,
      });

      await expect(promise).rejects.toMatchObject({
        code: 'ERR_BUSINESS_RULE_VIOLATION',
      });
      expect(defaultQuery.upsert).not.toHaveBeenCalled();
    });

    // CA34: null removes the setting.
    it('deletes the setting when the patch sends null', async () => {
      const client = buildAuthenticatedClient({});
      const { defaultQuery } = withDefaultAccountTables(
        client,
        COMPTE_COURANT_ID,
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });

      const result = await repo.updateSettings('user-1', {
        defaultAccountId: null,
      });

      expect(defaultQuery.delete).toHaveBeenCalledTimes(1);
      expect(defaultQuery.eq).toHaveBeenCalledWith('user_id', 'user-1');
      expect(result.defaultAccountId).toBeNull();
    });

    it('keeps the stored default when an older client omits the field', async () => {
      const client = buildAuthenticatedClient({});
      const { defaultQuery } = withDefaultAccountTables(
        client,
        COMPTE_COURANT_ID,
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => client,
      });
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      const result = await repo.updateSettings('user-1', { payDayOfMonth: 25 });

      expect(defaultQuery.upsert).not.toHaveBeenCalled();
      expect(defaultQuery.delete).not.toHaveBeenCalled();
      expect(result.defaultAccountId).toBe(COMPTE_COURANT_ID);
    });

    it('preserves existing payDayOfMonth when patch omits it', async () => {
      const authClient = buildAuthenticatedClient({
        firstName: 'Jane',
        payDayOfMonth: 15,
        currency: 'CHF',
      });
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });

      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      await repo.updateSettings('user-1', { currency: 'EUR' });

      expect(serviceRole.updateUserById).toHaveBeenCalledTimes(1);
      const sentMetadata =
        serviceRole.updateUserById.mock.calls[0]?.[1]?.user_metadata;
      expect(sentMetadata?.payDayOfMonth).toBe(15);
      expect(sentMetadata?.currency).toBe('EUR');
      expect(sentMetadata?.firstName).toBe('Jane');
    });

    it('preserves an existing locale when patch omits it', async () => {
      const authClient = buildAuthenticatedClient(
        { payDayOfMonth: 15 },
        {},
        {},
        { persistedLocale: 'de' },
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      const result = await repo.updateSettings('user-1', { payDayOfMonth: 5 });

      const sentMetadata =
        serviceRole.updateUserById.mock.calls[0]?.[1]?.user_metadata;
      expect(sentMetadata?.locale).toBeUndefined();
      expect(result.locale).toBe('de');
    });

    it('upserts locale through RLS without using the service role', async () => {
      const authClient = buildAuthenticatedClient(
        { payDayOfMonth: 15, currency: 'EUR' },
        {},
        {},
        { persistedLocale: 'de' },
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      const result = await repo.updateSettings('user-1', { locale: 'it' });

      expect(serviceRole.updateUserById).not.toHaveBeenCalled();
      expect(authClient.localeQuery.upsert).toHaveBeenCalledWith(
        { user_id: 'user-1', locale: 'it' },
        { onConflict: 'user_id' },
      );
      expect(result.locale).toBe('it');
    });

    it('throws BusinessException when the locale upsert fails', async () => {
      const authClient = buildAuthenticatedClient(
        {},
        {},
        {},
        {
          upsertError: new Error('upsert failure'),
        },
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });

      await expect(
        repo.updateSettings('user-1', { locale: 'it' }),
      ).rejects.toBeInstanceOf(BusinessException);
    });

    it('rejects a settings update for a different user id', async () => {
      const authClient = buildAuthenticatedClient({});
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      await expect(
        repo.updateSettings('user-2', { currency: 'EUR' }),
      ).rejects.toBeInstanceOf(BusinessException);
      expect(serviceRole.updateUserById).not.toHaveBeenCalled();
    });

    it('clears payDayOfMonth when patch sends null explicitly', async () => {
      const authClient = buildAuthenticatedClient({ payDayOfMonth: 15 });
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      await repo.updateSettings('user-1', { payDayOfMonth: null });

      const sentMetadata =
        serviceRole.updateUserById.mock.calls[0]?.[1]?.user_metadata;
      expect(sentMetadata?.payDayOfMonth).toBeNull();
    });

    it('throws BusinessException when admin update fails', async () => {
      const authClient = buildAuthenticatedClient({});
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });

      const serviceRole = {
        auth: {
          admin: {
            updateUserById: mock(() =>
              Promise.resolve({
                data: { user: null },
                error: new Error('admin failure'),
              }),
            ),
          },
        },
      };
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      await expect(
        repo.updateSettings('user-1', { currency: 'EUR' }),
      ).rejects.toBeInstanceOf(BusinessException);
    });
  });

  describe('scheduleDeletion', () => {
    it('returns existing scheduledDeletionAt without writing when already scheduled', async () => {
      const existing = '2026-05-08T10:00:00.000Z';
      const authClient = buildAuthenticatedClient(
        {},
        {},
        {
          scheduledDeletionAt: existing,
        },
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      const result = await repo.scheduleDeletion('user-1');

      expect(result).toEqual({
        scheduledDeletionAt: existing,
        alreadyScheduled: true,
      });
      expect(serviceRole.updateUserById).not.toHaveBeenCalled();
    });

    it('writes scheduledDeletionAt and returns alreadyScheduled=false otherwise', async () => {
      const authClient = buildAuthenticatedClient(
        {},
        {},
        {
          provider: 'email',
        },
      );
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      const result = await repo.scheduleDeletion('user-1');

      expect(result.alreadyScheduled).toBe(false);
      expect(typeof result.scheduledDeletionAt).toBe('string');
      expect(serviceRole.updateUserById).toHaveBeenCalledTimes(1);
      const sentMetadata =
        serviceRole.updateUserById.mock.calls[0]?.[1]?.app_metadata;
      expect(sentMetadata?.provider).toBe('email');
      expect(sentMetadata?.scheduledDeletionAt).toBe(
        result.scheduledDeletionAt,
      );
    });

    it('ignores a client-owned scheduledDeletionAt value', async () => {
      const authClient = buildAuthenticatedClient({
        scheduledDeletionAt: '2020-01-01T00:00:00.000Z',
      });
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      const result = await repo.scheduleDeletion('user-1');

      expect(result.alreadyScheduled).toBe(false);
      expect(serviceRole.updateUserById).toHaveBeenCalledTimes(1);
    });

    it('replaces invalid app_metadata with the server-owned deletion claim', async () => {
      const authClient = buildAuthenticatedClient({}, {}, 'invalid');
      Object.defineProperty(authenticatedProvider, 'client', {
        get: () => authClient,
      });
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      const result = await repo.scheduleDeletion('user-1');
      const sentMetadata =
        serviceRole.updateUserById.mock.calls[0]?.[1]?.app_metadata;

      expect(sentMetadata).toEqual({
        scheduledDeletionAt: result.scheduledDeletionAt,
      });
    });
  });

  describe('signOutGlobally', () => {
    it('calls service-role admin signOut with the access token', async () => {
      const serviceRole = buildServiceRoleClient();
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      await repo.signOutGlobally('access-token');

      expect(serviceRole.signOut).toHaveBeenCalledWith(
        'access-token',
        'global',
      );
    });

    it('throws BusinessException when admin signOut fails', async () => {
      const serviceRole = {
        auth: {
          admin: {
            signOut: mock(() => Promise.resolve({ error: new Error('boom') })),
          },
        },
      };
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => serviceRole,
      );

      await expect(repo.signOutGlobally('access-token')).rejects.toBeInstanceOf(
        BusinessException,
      );
    });
  });
});
