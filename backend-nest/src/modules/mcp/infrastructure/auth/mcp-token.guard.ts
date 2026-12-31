import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { toAuthenticatedUser } from '@common/guards/resolve-request-user';
import {
  SupabaseService,
  type AuthenticatedSupabaseClient,
} from '@modules/supabase/supabase.service';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import { isAccessMode } from '../../domain/access-mode';
import type { ActiveMcpConnection } from '../../domain/mcp-connection.entity';
import {
  McpOAuthProvider,
  type McpAuthInfo,
} from '../oauth/mcp-oauth.provider';

export interface McpRequest extends Request {
  auth?: McpAuthInfo;
  user?: AuthenticatedUser;
  supabase?: AuthenticatedSupabaseClient;
  mcpConnection?: ActiveMcpConnection;
}

/**
 * The SDK middleware verifies the external opaque bearer first. Only the
 * private owner session enters CLS; ordinary repositories keep their RLS.
 */
@Injectable()
export class McpTokenGuard implements CanActivate {
  constructor(
    @InjectPinoLogger(McpTokenGuard.name)
    private readonly logger: InfoLogger,
    private readonly supabaseService: SupabaseService,
    private readonly oauth: McpOAuthProvider,
    @Inject(ENCRYPTION_PORT)
    private readonly encryption: EncryptionPort,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<McpRequest>();
    const response = context.switchToHttp().getResponse<Response>();

    if (!request.auth) {
      throw this.#unauthorized(response, 'invalid MCP authentication');
    }
    const {
      userId,
      upstreamAccessToken: token,
      connectionId,
      mode,
      wrappedClientKey,
    } = request.auth.extra;

    const supabase = this.supabaseService.createAuthenticatedClient(token);
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (
      error ||
      !user ||
      user.id !== userId ||
      user.app_metadata?.scheduledDeletionAt
    ) {
      throw this.#unauthorized(response, 'token');
    }

    if (!isAccessMode(mode)) {
      throw this.#unauthorized(response, 'connection');
    }
    const clientKey = this.encryption.unwrapSecret(wrappedClientKey);
    // No `request.user` yet: ClientKeyCleanupInterceptor cannot zero this key.
    try {
      await this.encryption.ensureDekFor({ id: user.id, clientKey });
    } catch (error) {
      clientKey.fill(0);
      // A 401 would make the assistant ask its user to connect again.
      if (
        error instanceof HttpException &&
        error.getStatus() === HttpStatus.TOO_MANY_REQUESTS
      ) {
        throw error;
      }
      throw this.#unauthorized(response, 'vault');
    }

    request.user = { ...toAuthenticatedUser(user, token), clientKey };
    request.supabase = supabase;
    request.mcpConnection = { id: connectionId, mode };
    return true;
  }

  #unauthorized(response: Response, reason: string): UnauthorizedException {
    this.logger.warn({ reason }, 'MCP request rejected');
    response.setHeader(
      'WWW-Authenticate',
      `Bearer resource_metadata="${getOAuthProtectedResourceMetadataUrl(this.oauth.resource)}"`,
    );
    // One generic message: the reason is logged, never leaked to the caller.
    return new UnauthorizedException('Unauthorized');
  }
}
