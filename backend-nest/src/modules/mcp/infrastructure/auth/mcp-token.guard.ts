import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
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

export interface McpRequest extends Request {
  auth?: AuthInfo;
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
  readonly #resourceUrl: string;

  constructor(
    @InjectPinoLogger(McpTokenGuard.name)
    private readonly logger: InfoLogger,
    private readonly supabaseService: SupabaseService,
    config: ConfigService,
    @Inject(ENCRYPTION_PORT)
    private readonly encryption: EncryptionPort,
  ) {
    this.#resourceUrl = new URL(
      config.getOrThrow<string>('MCP_RESOURCE_URL'),
    ).href;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<McpRequest>();
    const response = context.switchToHttp().getResponse<Response>();

    const { token, userId, clientId, connectionId, mode, wrappedClientKey } =
      this.#readBearer(request, response);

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
    const connection: ActiveMcpConnection = {
      id: connectionId,
      clientId,
      mode,
      clientKey: this.encryption.unwrapSecret(wrappedClientKey),
    };
    // No `request.user` yet: ClientKeyCleanupInterceptor cannot zero this key.
    try {
      await this.encryption.ensureDekFor({
        id: user.id,
        clientKey: connection.clientKey,
      });
    } catch {
      connection.clientKey.fill(0);
      throw this.#unauthorized(response, 'vault');
    }

    request.user = {
      ...toAuthenticatedUser(user, token),
      clientKey: connection.clientKey,
    };
    request.supabase = supabase;
    request.mcpConnection = connection;
    return true;
  }

  /** What `McpOAuthProvider.verifyAccessToken` found: a live grant, read once per request. */
  #readBearer(request: McpRequest, response: Response) {
    const auth = request.auth;
    const {
      userId,
      upstreamAccessToken: token,
      connectionId,
      mode,
      wrappedClientKey,
    } = auth?.extra ?? {};
    if (
      !auth ||
      auth.resource?.href !== this.#resourceUrl ||
      !auth.clientId.startsWith('pulpe_') ||
      typeof userId !== 'string' ||
      typeof token !== 'string' ||
      typeof connectionId !== 'string' ||
      typeof wrappedClientKey !== 'string'
    ) {
      throw this.#unauthorized(response, 'invalid MCP authentication');
    }
    return {
      token,
      userId,
      clientId: auth.clientId,
      connectionId,
      mode,
      wrappedClientKey,
    };
  }

  #unauthorized(response: Response, reason: string): UnauthorizedException {
    this.logger.warn({ reason }, 'MCP request rejected');
    response.setHeader(
      'WWW-Authenticate',
      `Bearer resource_metadata="${getOAuthProtectedResourceMetadataUrl(new URL(this.#resourceUrl))}"`,
    );
    // One generic message: the reason is logged, never leaked to the caller.
    return new UnauthorizedException('Unauthorized');
  }
}
