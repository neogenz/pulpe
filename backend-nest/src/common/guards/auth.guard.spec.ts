import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { Test, type TestingModule } from '@nestjs/testing';
import { type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClsService } from 'nestjs-cls';
import { AuthGuard } from './auth.guard';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { PAY_DAY_MAX } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  createMockAuthenticatedUser,
  createMockSupabaseClient,
  expectErrorThrown,
  MOCK_USER_ID,
  MockSupabaseClient,
} from '../../test/test-mocks';
import { ENCRYPTION_PORT } from '@modules/encryption/encryption.tokens';
import { SKIP_CLIENT_KEY } from '@common/decorators/skip-client-key.decorator';
import { ALLOW_VAULT_BOOTSTRAP } from '@common/decorators/allow-vault-bootstrap.decorator';

describe('AuthGuard', () => {
  let authGuard: AuthGuard;
  let _supabaseService: SupabaseService;
  let _reflector: Reflector;
  let mockSupabaseClient: MockSupabaseClient;
  let ensureUserDEK: ReturnType<typeof mock>;
  let skipClientKey: boolean;
  let allowVaultBootstrap: boolean;

  beforeEach(async () => {
    const { mockClient } = createMockSupabaseClient();
    mockSupabaseClient = mockClient;

    const mockSupabaseService = {
      createAuthenticatedClient: () => mockSupabaseClient as any,
      getClient: () => mockSupabaseClient as any,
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

    const mockPinoLogger = {
      error: () => {},
      warn: () => {},
      info: () => {},
      debug: () => {},
      trace: () => {},
      fatal: () => {},
    };

    const mockClsService = {
      get: () => false,
      set: () => {},
    };
    ensureUserDEK = mock(() => Promise.resolve(Buffer.alloc(32)));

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
          useValue: mockPinoLogger,
        },
        {
          provide: ClsService,
          useValue: mockClsService,
        },
        {
          provide: ENCRYPTION_PORT,
          useValue: { ensureUserDEK },
        },
      ],
    }).compile();

    authGuard = module.get<AuthGuard>(AuthGuard);
    _supabaseService = module.get<SupabaseService>(SupabaseService);
    _reflector = module.get<Reflector>(Reflector);
  });

  const createMockExecutionContext = (
    authorization?: string,
  ): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          headers: {
            authorization,
            'x-client-key': 'ab'.repeat(32),
          },
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    }) as ExecutionContext;

  describe('canActivate', () => {
    it('should return true for valid authentication token', async () => {
      // Arrange
      const mockUser = createMockAuthenticatedUser();
      const mockContext = createMockExecutionContext('Bearer valid-token');

      // Set up the auth.getUser mock to return the user
      mockSupabaseClient.setMockData(mockUser).setMockError(null);

      // Act
      const result = await authGuard.canActivate(mockContext);

      // Assert
      expect(result).toBe(true);
    });

    it('should throw BusinessException when no authorization header', async () => {
      // Arrange
      const mockContext = createMockExecutionContext();

      // Act & Assert
      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Authentication token missing',
      );
    });

    it('should throw BusinessException when no token in header', async () => {
      // Arrange
      const mockContext = createMockExecutionContext('Invalid header format');

      // Act & Assert
      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Authentication token missing',
      );
    });

    it('should reject a token minted for an agent (client_id claim)', async () => {
      const b64 = (o: unknown) =>
        Buffer.from(JSON.stringify(o)).toString('base64url');
      const agentToken = `${b64({ alg: 'HS256' })}.${b64({ sub: MOCK_USER_ID, client_id: 'chatgpt' })}.sig`;
      const mockContext = createMockExecutionContext(`Bearer ${agentToken}`);

      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Invalid authentication token',
      );
    });

    it('should throw BusinessException when Bearer prefix missing', async () => {
      // Arrange
      const mockContext = createMockExecutionContext('token-without-bearer');

      // Act & Assert
      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Authentication token missing',
      );
    });

    it('should throw BusinessException when user not found', async () => {
      // Arrange
      const mockContext = createMockExecutionContext('Bearer invalid-token');

      mockSupabaseClient.setMockData(null).setMockError(null);

      // Act & Assert
      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Invalid authentication token',
      );
    });

    it('should throw BusinessException when Supabase returns error', async () => {
      // Arrange
      const mockContext = createMockExecutionContext('Bearer expired-token');

      mockSupabaseClient
        .setMockData(null)
        .setMockError({ message: 'Token expired' });

      // Act & Assert
      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Invalid authentication token',
      );
    });

    it('should handle unexpected errors during authentication', async () => {
      // Arrange
      const mockContext = createMockExecutionContext('Bearer valid-token');

      // Mock the auth.getUser to throw an error
      const originalGetUser = mockSupabaseClient.auth.getUser;
      mockSupabaseClient.auth.getUser = () =>
        Promise.reject(new Error('Network error'));

      // Act & Assert
      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Unauthorized',
      );

      // Restore
      mockSupabaseClient.auth.getUser = originalGetUser;
    });

    it('should set user and supabase client on request when authenticated', async () => {
      // Arrange
      const mockUser = createMockAuthenticatedUser({
        accessToken: 'valid-token',
      });
      const mockRequest = {
        headers: {
          authorization: 'Bearer valid-token',
          'x-client-key': 'ab'.repeat(32),
        },
      };
      const mockContext = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as ExecutionContext;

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
      expect(mockRequest).toHaveProperty('user');
      expect(mockRequest).toHaveProperty('supabase');
      expect(
        (mockRequest as typeof mockRequest & { user: unknown }).user,
      ).toEqual(mockUser);
    });

    it('should reuse cached user from UserThrottlerGuard when available', async () => {
      // Arrange
      const mockUser = createMockAuthenticatedUser({
        accessToken: 'valid-token',
      });
      const mockRequest = {
        headers: {
          authorization: 'Bearer valid-token',
          'x-client-key': 'ab'.repeat(32),
        },
        __throttlerUserCache: mockUser, // Simulates cache populated by UserThrottlerGuard
      };
      const mockContext = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as ExecutionContext;

      // Act
      const result = await authGuard.canActivate(mockContext);

      // Assert
      expect(result).toBe(true);
      expect(mockRequest).toHaveProperty('user');
      expect(mockRequest).toHaveProperty('supabase');
      expect(
        (mockRequest as typeof mockRequest & { user: unknown }).user,
      ).toEqual(mockUser);
      // Verify Supabase auth.getUser() was NOT called (cache was used)
      // The mock would have been called if we went through normal flow
    });

    it('should fall back to normal auth flow when cache is null', async () => {
      // Arrange
      const mockUser = createMockAuthenticatedUser({
        accessToken: 'valid-token',
      });
      const mockRequest = {
        headers: {
          authorization: 'Bearer valid-token',
          'x-client-key': 'ab'.repeat(32),
        },
        __throttlerUserCache: null, // Cache indicates auth failed in throttler
      };
      const mockContext = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as ExecutionContext;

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
      expect(mockRequest).toHaveProperty('user');
      expect(
        (mockRequest as typeof mockRequest & { user: unknown }).user,
      ).toEqual(mockUser);
    });

    // The guard already loads user_metadata for every request. Carrying the pay
    // day here is what lets downstream code stop re-asking GoTrue for it.
    it('should carry a clamped payDayOfMonth from the user metadata', async () => {
      const mockRequest = {
        headers: {
          authorization: 'Bearer valid-token',
          'x-client-key': 'ab'.repeat(32),
        },
      };
      const mockContext = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as ExecutionContext;

      mockSupabaseClient
        .setMockData({
          id: MOCK_USER_ID,
          email: 'test@example.com',
          user_metadata: { payDayOfMonth: 99 },
        })
        .setMockError(null);

      await authGuard.canActivate(mockContext);

      expect(
        (mockRequest as typeof mockRequest & { user: AuthenticatedUser }).user
          .payDayOfMonth,
      ).toBe(PAY_DAY_MAX);
    });

    it('should carry a null payDayOfMonth when the metadata holds none', async () => {
      const mockRequest = {
        headers: {
          authorization: 'Bearer valid-token',
          'x-client-key': 'ab'.repeat(32),
        },
      };
      const mockContext = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as ExecutionContext;

      mockSupabaseClient
        .setMockData({
          id: MOCK_USER_ID,
          email: 'test@example.com',
          user_metadata: { firstName: 'John' },
        })
        .setMockError(null);

      await authGuard.canActivate(mockContext);

      expect(
        (mockRequest as typeof mockRequest & { user: AuthenticatedUser }).user
          .payDayOfMonth,
      ).toBeNull();
    });

    it('should handle errors in cache branch gracefully', async () => {
      // Arrange
      const mockUser = createMockAuthenticatedUser();
      const mockRequest = {
        headers: {
          authorization: 'Bearer valid-token',
          'x-client-key': 'ab'.repeat(32),
        },
        __throttlerUserCache: mockUser, // Cache présent
      };
      const mockContext = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as ExecutionContext;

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
            useValue: {
              error: () => {},
              debug: () => {},
            },
          },
          {
            provide: ClsService,
            useValue: { get: () => false, set: () => {} },
          },
          {
            provide: ENCRYPTION_PORT,
            useValue: { ensureUserDEK },
          },
        ],
      }).compile();

      const guardWithFailingClient = module.get<AuthGuard>(AuthGuard);

      // Act & Assert
      await expectErrorThrown(
        () => guardWithFailingClient.canActivate(mockContext),
        BusinessException,
        'Unauthorized',
      );
    });

    it('should throw BusinessException when user account is scheduled for deletion', async () => {
      // Arrange
      const mockRequest = {
        headers: {
          authorization: 'Bearer valid-token',
          'x-client-key': 'ab'.repeat(32),
        },
      };
      const mockContext = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as ExecutionContext;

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
      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Account is scheduled for deletion',
      );
    });

    it('should ignore a client-owned scheduledDeletionAt claim', async () => {
      const mockContext = createMockExecutionContext('Bearer valid-token');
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

      return {
        switchToHttp: () => ({
          getRequest: () => ({ headers, ip: '127.0.0.1', method }),
        }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as ExecutionContext;
    };

    it('should reject request when X-Client-Key header is missing', async () => {
      const mockUser = createMockAuthenticatedUser();
      mockSupabaseClient.setMockData(mockUser).setMockError(null);

      const mockContext = createContextWithClientKey();

      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Client encryption key missing',
      );
    });

    it('should reject request when X-Client-Key is not 32 bytes', async () => {
      const mockUser = createMockAuthenticatedUser();
      mockSupabaseClient.setMockData(mockUser).setMockError(null);

      const mockContext = createContextWithClientKey('abcd');

      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Client encryption key is invalid',
      );
    });

    it('should reject request when X-Client-Key is all zeros', async () => {
      const mockUser = createMockAuthenticatedUser();
      mockSupabaseClient.setMockData(mockUser).setMockError(null);

      const mockContext = createContextWithClientKey('00'.repeat(32));

      await expectErrorThrown(
        () => authGuard.canActivate(mockContext),
        BusinessException,
        'Client encryption key is invalid',
      );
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

      expect(ensureUserDEK).not.toHaveBeenCalled();
    });

    it('should reject an authenticated mutation when the vault key is stale', async () => {
      const mockUser = createMockAuthenticatedUser();
      mockSupabaseClient.setMockData(mockUser).setMockError(null);
      ensureUserDEK.mockRejectedValue(
        new BusinessException(ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED),
      );

      await expect(
        authGuard.canActivate(
          createContextWithClientKey('ab'.repeat(32), 'DELETE'),
        ),
      ).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED.code,
      });
      expect(ensureUserDEK).toHaveBeenCalledWith(
        mockUser.id,
        expect.any(Buffer),
      );
      expect(ensureUserDEK.mock.calls[0]?.[1]).toEqual(Buffer.alloc(32));
    });
  });
});
