import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { Request } from 'express';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SupabaseService } from '@modules/supabase/supabase.service';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { SupabaseClient } from '@/types/supabase-helpers';
import { SKIP_CLIENT_KEY } from '@common/decorators/skip-client-key.decorator';
import { resolvePayDayOfMonth } from '@common/utils/pay-day';
import { ClsService } from 'nestjs-cls';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/encryption.tokens';
import { ALLOW_VAULT_BOOTSTRAP } from '@common/decorators/allow-vault-bootstrap.decorator';
import { isAgentToken } from '@modules/mcp/infrastructure/auth/mcp-token.guard';

const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

interface RequestWithCache extends Request {
  __throttlerUserCache?: AuthenticatedUser | null;
  user?: AuthenticatedUser;
  supabase?: SupabaseClient;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @InjectPinoLogger(AuthGuard.name)
    private readonly logger: InfoLogger,
    private readonly supabaseService: SupabaseService,
    private readonly reflector: Reflector,
    private readonly cls: ClsService,
    @Inject(ENCRYPTION_PORT)
    private readonly encryption: EncryptionPort,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const skipClientKey = this.reflector.getAllAndOverride<boolean>(
      SKIP_CLIENT_KEY,
      [context.getHandler(), context.getClass()],
    );
    const allowVaultBootstrap = this.reflector.getAllAndOverride<boolean>(
      ALLOW_VAULT_BOOTSTRAP,
      [context.getHandler(), context.getClass()],
    );

    const request: RequestWithCache = context.switchToHttp().getRequest();
    const accessToken = this.extractTokenFromHeader(request);

    if (!accessToken) {
      throw new BusinessException(ERROR_DEFINITIONS.AUTH_TOKEN_MISSING);
    }

    // A token minted for an agent (OAuth client) is only valid on /mcp.
    if (isAgentToken(accessToken)) {
      throw new BusinessException(ERROR_DEFINITIONS.AUTH_TOKEN_INVALID);
    }

    if (request.__throttlerUserCache) {
      return this.authenticateWithCache(
        request,
        accessToken,
        skipClientKey,
        allowVaultBootstrap,
      );
    }

    return this.authenticateWithSupabase(
      request,
      accessToken,
      skipClientKey,
      allowVaultBootstrap,
    );
  }

  private async authenticateWithCache(
    request: RequestWithCache,
    accessToken: string,
    skipClientKey: boolean,
    allowVaultBootstrap: boolean,
  ): Promise<boolean> {
    try {
      const cachedUser = request.__throttlerUserCache;
      if (!cachedUser?.id) {
        throw new BusinessException(ERROR_DEFINITIONS.AUTH_UNAUTHORIZED);
      }

      const supabase =
        this.supabaseService.createAuthenticatedClient(accessToken);

      this.logger.debug(
        { userId: cachedUser.id },
        'Reusing cached user from throttler guard',
      );

      const clientKey = this.#resolveClientKey(request, skipClientKey);
      const authenticatedUser = { ...cachedUser, accessToken, clientKey };
      return this.#finishAuthentication(
        request,
        authenticatedUser,
        supabase,
        skipClientKey,
        allowVaultBootstrap,
      );
    } catch (error) {
      if (error instanceof BusinessException) {
        throw error;
      }
      throw new BusinessException(ERROR_DEFINITIONS.AUTH_UNAUTHORIZED);
    }
  }

  private async authenticateWithSupabase(
    request: RequestWithCache,
    accessToken: string,
    skipClientKey: boolean,
    allowVaultBootstrap: boolean,
  ): Promise<boolean> {
    try {
      const supabase =
        this.supabaseService.createAuthenticatedClient(accessToken);

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new BusinessException(ERROR_DEFINITIONS.AUTH_TOKEN_INVALID);
      }

      if (user.app_metadata?.scheduledDeletionAt) {
        throw new BusinessException(ERROR_DEFINITIONS.USER_ACCOUNT_BLOCKED);
      }

      const clientKey = this.#resolveClientKey(request, skipClientKey);

      const authenticatedUser: AuthenticatedUser = {
        id: user.id,
        email: user.email!,
        firstName: user.user_metadata?.firstName,
        lastName: user.user_metadata?.lastName,
        accessToken,
        clientKey,
        payDayOfMonth: resolvePayDayOfMonth(user.user_metadata),
      };

      return this.#finishAuthentication(
        request,
        authenticatedUser,
        supabase,
        skipClientKey,
        allowVaultBootstrap,
      );
    } catch (error) {
      if (error instanceof BusinessException) {
        throw error;
      }
      throw new BusinessException(ERROR_DEFINITIONS.AUTH_UNAUTHORIZED);
    }
  }

  private extractTokenFromHeader(request: {
    headers?: { authorization?: string };
  }): string | undefined {
    const authHeader = request.headers?.authorization;
    if (!authHeader) return undefined;

    const [type, token] = authHeader.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }

  #resolveClientKey(request: RequestWithCache, skipClientKey: boolean): Buffer {
    return skipClientKey
      ? Buffer.alloc(32, 0)
      : this.#extractClientKey(request);
  }

  async #finishAuthentication(
    request: RequestWithCache,
    user: AuthenticatedUser,
    supabase: SupabaseClient,
    skipClientKey: boolean,
    allowVaultBootstrap: boolean,
  ): Promise<boolean> {
    const method = request.method?.toUpperCase();
    if (
      method &&
      !SAFE_HTTP_METHODS.has(method) &&
      !skipClientKey &&
      !allowVaultBootstrap
    ) {
      try {
        await this.encryption.ensureUserDEK(user.id, user.clientKey);
      } catch (error) {
        user.clientKey.fill(0);
        throw error;
      }
    }

    request.user = user;
    request.supabase = supabase;
    this.cls.set('user', user);
    this.cls.set('supabase', supabase);
    return true;
  }

  #extractClientKey(request: RequestWithCache): Buffer {
    const clientKeyHex = request.headers?.['x-client-key'] as
      | string
      | undefined;

    const metadata = {
      userAgent: request.headers?.['user-agent'],
      ip: request.ip,
    };

    if (!clientKeyHex) {
      this.logger.warn(metadata, 'Missing X-Client-Key header');
      throw new BusinessException(ERROR_DEFINITIONS.AUTH_CLIENT_KEY_MISSING);
    }

    const clientKey = Buffer.from(clientKeyHex, 'hex');
    if (clientKey.length !== 32) {
      this.logger.warn(metadata, 'X-Client-Key is not 32 bytes');
      throw new BusinessException(ERROR_DEFINITIONS.AUTH_CLIENT_KEY_INVALID);
    }

    if (clientKey.every((byte) => byte === 0)) {
      this.logger.warn(metadata, 'X-Client-Key is all zeros');
      throw new BusinessException(ERROR_DEFINITIONS.AUTH_CLIENT_KEY_INVALID);
    }

    return clientKey;
  }
}
