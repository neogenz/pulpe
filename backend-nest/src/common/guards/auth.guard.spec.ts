import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { Test, type TestingModule } from '@nestjs/testing';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClsService } from 'nestjs-cls';
import { AuthGuard } from './auth.guard';
import { resolveRequestUser } from './resolve-request-user';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { PAY_DAY_MAX } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
  createMockSupabaseClient,
  MOCK_USER_ID,
  MockSupabaseClient,
} from '@/test/test-mocks';
import { ENCRYPTION_PORT } from '@modules/encryption/domain/ports/encryption.port';
import { SKIP_CLIENT_KEY } from '@common/decorators/skip-client-key.decorator';
import { ALLOW_VAULT_BOOTSTRAP } from '@common/decorators/allow-vault-bootstrap.decorator';

describe('AuthGuard', () => {
  let authGuard: AuthGuard;
  let _supabaseService: SupabaseService;
  let mockSupabaseClient: MockSupabaseClient;
  let createAuthenticatedClient: ReturnType<typeof mock>;
  let clsSet: ReturnType<typeof mock>;
  let ensureDekFor: ReturnType<typeof mock>;
  let skipClientKey: boolean;
  let allowVaultBootstrap: boolean;

  beforeEach(async () => {
    const { mockClient } = createMockSupabaseClient();
    mockSupabaseClient = mockClient;

    createAuthenticatedClient = mock(() => mockSupabaseClient as any);
    const mockSupabaseService = {
      createAuthenticatedClient,
      getServiceRoleClient: () => mockSupabaseClient as any,
    };

    skipClientKey = false;
    allowVaultBootstrap = false;
    const mockReflector = {
      get: () => undefined,
      getAllAndOverride: (key: string) => {
        if (key === SKIP_CLIENT_KEY) return skipClientKey;
        if (key === ALLOW_VAULT_BOOTSTRAP) return allowVaultBootstrap;
        return false;
      },
    };

    clsSet = mock(() => {});
    const mockClsService = {
      get: () => false,
      set: clsSet,
    };
    ensureDekFor = mock(() => Promise.resolve(Buffer.alloc(32)));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthGuard,
        {
          provide: SupabaseService,
          useValue: mockSupabaseService,
        },
        {
          provide: Reflector,
          useValue: mockReflector,
        },
        {
          provide: getLoggerToken(AuthGuard.name),
          useValue: createMockPinoLogger(),
        },
        {
          provide: ClsService,
          useValue: mockClsService,
        },
        {
          provide: ENCRYPTION_PORT,
          useValue: { ensureDekFor },
        },
      ],
    }).compile();

    authGuard = module.get<AuthGuard>(AuthGuard);
    _supabaseService = module.get<SupabaseService>(SupabaseService);
  });

  const createRequest = (
    authorization?: string,
  ): { headers: Record<string, unknown>; user?: AuthenticatedUser } => ({
    headers: { authorization, 'x-client-key': 'ab'.repeat(32) },
  });

  /** Hands out the same request each time: the guard writes the user on it. */
  const createMockExecutionContext = (request: object): ExecutionContext =>
    ({
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => ({}),
      getClass: () => ({}),
    }) as ExecutionContext;

  describe('canActivate', () => {
    it('should return true for valid authentication token', async () => {
      // Arrange
      const mockUser = createMockAuthenticatedUser();
      const mockContext = createMockExecutionContext(
        createRequest('Bearer valid-token'),
      );

      // Set up the auth.getUser mock to return the user
      mockSupabaseClient.setMockData(mockUser).setMockError(null);

      // Act
      const result = await authGuard.canActivate(mockContext);

      // Assert
      expect(result).toBe(true);
    });

    it('should throw BusinessException when no authorization header', async () => {
      // Arrange
      const mockContext = createMockExecutionContext(createRequest());

      // Act & Assert
      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_AUTH_TOKEN_MISSING',
      });
    });

    it('should throw BusinessException when no token in header', async () => {
      // Arrange
      const mockContext = createMockExecutionContext(
        createRequest('Invalid header format'),
      );

      // Act & Assert
      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_AUTH_TOKEN_MISSING',
      });
    });

    it('should reject a token minted for an agent (client_id claim)', async () => {
      const b64 = (o: unknown) =>
        Buffer.from(JSON.stringify(o)).toString('base64url');
      const agentToken = `${b64({ alg: 'HS256' })}.${b64({ sub: MOCK_USER_ID, client_id: 'chatgpt' })}.sig`;
      const mockContext = createMockExecutionContext(
        createRequest(`Bearer ${agentToken}`),
      );

      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_AUTH_TOKEN_INVALID',
      });
    });

    it('should throw BusinessException when Bearer prefix missing', async () => {
      // Arrange
      const mockContext = createMockExecutionContext(
        createRequest('token-without-bearer'),
      );

      // Act & Assert
      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_AUTH_TOKEN_MISSING',
      });
    });

    it('should throw BusinessException when user not found', async () => {
      // Arrange
      const mockContext = createMockExecutionContext(
        createRequest('Bearer invalid-token'),
      );

      mockSupabaseClient.setMockData(null).setMockError(null);

      // Act & Assert
      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_AUTH_TOKEN_INVALID',
      });
    });

    it('should throw BusinessException when Supabase returns error', async () => {
      // Arrange
      const mockContext = createMockExecutionContext(
        createRequest('Bearer expired-token'),
      );

      mockSupabaseClient
        .setMockData(null)
        .setMockError({ message: 'Token expired' });

      // Act & Assert
      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_AUTH_TOKEN_INVALID',
      });
    });

    it('should handle unexpected errors during authentication', async () => {
      // Arrange
      const mockContext = createMockExecutionContext(
        createRequest('Bearer valid-token'),
      );

      // Mock the auth.getUser to throw an error
      const originalGetUser = mockSupabaseClient.auth.getUser;
      mockSupabaseClient.auth.getUser = () =>
        Promise.reject(new Error('Network error'));

      // Act & Assert
      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_AUTH_UNAUTHORIZED',
      });

      // Restore
      mockSupabaseClient.auth.getUser = originalGetUser;
    });

    it('should put the user on the request, and the user with its client in CLS', async () => {
      // Arrange
      const mockUser = createMockAuthenticatedUser({
        accessToken: 'valid-token',
      });
      const mockRequest = createRequest('Bearer valid-token');
      const mockContext = createMockExecutionContext(mockRequest);

      // Set up the auth mock to return a user in the expected format
      mockSupabaseClient
        .setMockData({
          id: mockUser.id,
          email: mockUser.email,
          user_metadata: {
            firstName: mockUser.firstName,
            lastName: mockUser.lastName,
          },
        })
        .setMockError(null);

      // Act
      const result = await authGuard.canActivate(mockContext);

      // Assert
      expect(result).toBe(true);
      expect(mockRequest.user).toEqual(mockUser);
      expect(clsSet.mock.calls).toEqual([
        ['user', mockUser],
        ['supabase', mockSupabaseClient],
      ]);
    });

    it.each([
      ['a valid token', { data: { id: MOCK_USER_ID }, error: null }, 1],
      ['a refused token', { data: null, error: { status: 401 } }, 1],
      ['an outage', { data: null, error: { status: 503 } }, 2],
      ['a network failure', new Error('Network error'), 2],
    ])(
      'should ask Supabase the right number of times after %s',
      async (_case, answer, expectedCalls) => {
        const getUser = mock(async () => {
          if (answer instanceof Error) throw answer;
          return { data: { user: answer.data }, error: answer.error };
        });
        mockSupabaseClient.auth.getUser = getUser as any;
        const request = createRequest('Bearer valid-token');
        const context = createMockExecutionContext(request);

        // What UserThrottlerGuard does before AuthGuard runs.
        await resolveRequestUser(request as any, _supabaseService).catch(
          () => undefined,
        );
        await authGuard.canActivate(context).catch(() => undefined);

        expect(getUser).toHaveBeenCalledTimes(expectedCalls);
        expect(createAuthenticatedClient).toHaveBeenCalledTimes(expectedCalls);
      },
    );

    // The guard already loads user_metadata for every request. Carrying the pay
    // day here is what lets downstream code stop re-asking GoTrue for it.
    it('should carry a clamped payDayOfMonth and the raw currency from the user metadata', async () => {
      const mockRequest = createRequest('Bearer valid-token');
      const mockContext = createMockExecutionContext(mockRequest);

      mockSupabaseClient
        .setMockData({
          id: MOCK_USER_ID,
          email: 'test@example.com',
          user_metadata: { payDayOfMonth: 99, currency: 'EUR' },
        })
        .setMockError(null);

      await authGuard.canActivate(mockContext);

      expect(mockRequest.user).toMatchObject({
        payDayOfMonth: PAY_DAY_MAX,
        currency: 'EUR',
      });
    });

    it('should carry a null payDayOfMonth when the metadata holds none', async () => {
      const mockRequest = createRequest('Bearer valid-token');
      const mockContext = createMockExecutionContext(mockRequest);

      mockSupabaseClient
        .setMockData({
          id: MOCK_USER_ID,
          email: 'test@example.com',
          user_metadata: { firstName: 'John' },
        })
        .setMockError(null);

      await authGuard.canActivate(mockContext);

      expect(mockRequest.user?.payDayOfMonth).toBeNull();
    });

    it('should answer Unauthorized when the Supabase client cannot be built', async () => {
      // Arrange
      const mockContext = createMockExecutionContext(
        createRequest('Bearer valid-token'),
      );

      // Mock createAuthenticatedClient to throw
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AuthGuard,
          {
            provide: SupabaseService,
            useValue: {
              createAuthenticatedClient: () => {
                throw new Error('Network error');
              },
            },
          },
          {
            provide: Reflector,
            useValue: { get: () => undefined, getAllAndOverride: () => false },
          },
          {
            provide: getLoggerToken(AuthGuard.name),
            useValue: createMockPinoLogger(),
          },
          {
            provide: ClsService,
            useValue: { get: () => false, set: () => {} },
          },
          {
            provide: ENCRYPTION_PORT,
            useValue: { ensureDekFor },
          },
        ],
      }).compile();

      const guardWithFailingClient = module.get<AuthGuard>(AuthGuard);

      // Act & Assert
      await expect(
        guardWithFailingClient.canActivate(mockContext),
      ).rejects.toMatchObject({ code: 'ERR_AUTH_UNAUTHORIZED' });
    });

    it('should throw BusinessException when user account is scheduled for deletion', async () => {
      // Arrange
      const mockContext = createMockExecutionContext(
        createRequest('Bearer valid-token'),
      );

      // Set up the auth mock to return a server-owned deletion claim.
      mockSupabaseClient
        .setMockData({
          id: 'user-scheduled-deletion',
          email: 'scheduled@example.com',
          app_metadata: {
            scheduledDeletionAt: '2025-01-20T12:00:00.000Z',
          },
          user_metadata: {
            firstName: 'John',
            lastName: 'Doe',
          },
        })
        .setMockError(null);

      // Act & Assert
      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_USER_ACCOUNT_BLOCKED',
      });
    });

    it('should ignore a client-owned scheduledDeletionAt claim', async () => {
      const mockContext = createMockExecutionContext(
        createRequest('Bearer valid-token'),
      );
      mockSupabaseClient
        .setMockData({
          id: 'active-user',
          email: 'active@example.com',
          app_metadata: {},
          user_metadata: {
            scheduledDeletionAt: '2020-01-01T00:00:00.000Z',
          },
        })
        .setMockError(null);

      await expect(authGuard.canActivate(mockContext)).resolves.toBe(true);
    });
  });

  describe('client key validation', () => {
    const createContextWithClientKey = (
      clientKeyHeader?: string,
      method?: string,
    ): ExecutionContext => {
      const headers: Record<string, string> = {
        authorization: 'Bearer valid-token',
      };
      if (clientKeyHeader !== undefined) {
        headers['x-client-key'] = clientKeyHeader;
      }

      return createMockExecutionContext({ headers, ip: '127.0.0.1', method });
    };

    it('should reject request when X-Client-Key header is missing', async () => {
      const mockUser = createMockAuthenticatedUser();
      mockSupabaseClient.setMockData(mockUser).setMockError(null);

      const mockContext = createContextWithClientKey();

      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_AUTH_CLIENT_KEY_MISSING',
      });
    });

    it('should reject request when X-Client-Key is not 32 bytes', async () => {
      const mockUser = createMockAuthenticatedUser();
      mockSupabaseClient.setMockData(mockUser).setMockError(null);

      const mockContext = createContextWithClientKey('abcd');

      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_AUTH_CLIENT_KEY_INVALID',
      });
    });

    it('should reject request when X-Client-Key is all zeros', async () => {
      const mockUser = createMockAuthenticatedUser();
      mockSupabaseClient.setMockData(mockUser).setMockError(null);

      const mockContext = createContextWithClientKey('00'.repeat(32));

      await expect(authGuard.canActivate(mockContext)).rejects.toMatchObject({
        code: 'ERR_AUTH_CLIENT_KEY_INVALID',
      });
    });

    it('should accept request with valid 32-byte non-zero X-Client-Key', async () => {
      const mockUser = createMockAuthenticatedUser();
      mockSupabaseClient.setMockData(mockUser).setMockError(null);

      const mockContext = createContextWithClientKey('ab'.repeat(32));

      const result = await authGuard.canActivate(mockContext);
      expect(result).toBe(true);
    });

    it('should keep safe reads and explicit crypto exceptions tolerant', async () => {
      const mockUser = createMockAuthenticatedUser();
      mockSupabaseClient.setMockData(mockUser).setMockError(null);

      await authGuard.canActivate(
        createContextWithClientKey('ab'.repeat(32), 'GET'),
      );
      skipClientKey = true;
      await authGuard.canActivate(
        createContextWithClientKey(undefined, 'POST'),
      );
      skipClientKey = false;
      allowVaultBootstrap = true;
      await authGuard.canActivate(
        createContextWithClientKey('ab'.repeat(32), 'POST'),
      );

      expect(ensureDekFor).not.toHaveBeenCalled();
    });

    it('should reject an authenticated mutation when the vault key is stale', async () => {
      const mockUser = createMockAuthenticatedUser();
      mockSupabaseClient.setMockData(mockUser).setMockError(null);
      ensureDekFor.mockRejectedValue(
        new BusinessException(ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED),
      );

      await expect(
        authGuard.canActivate(
          createContextWithClientKey('ab'.repeat(32), 'DELETE'),
        ),
      ).rejects.toMatchObject({
        code: 'ERR_ENCRYPTION_KEY_CHECK_FAILED',
      });
      expect(ensureDekFor.mock.calls).toMatchObject([
        [{ id: mockUser.id, clientKey: Buffer.alloc(32) }],
      ]);
    });
  });
});
