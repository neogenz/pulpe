import { Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ThrottlerGuard,
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  type ThrottlerModuleOptions,
  type ThrottlerRequest,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { PinoLogger, InjectPinoLogger } from 'nestjs-pino';
import { Request } from 'express';
import {
  isRailwayProxyTrusted,
  proxyClientIp,
} from '@common/utils/proxy-client-ip';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { isDemoPath, PUBLIC_THROTTLER_NAME } from '@config/throttler.config';
import { resolveRequestUser } from './resolve-request-user';

/**
 * Rate limits by user ID for authenticated requests and by client IP otherwise.
 *
 * Registered as `APP_GUARD`, so it runs before the controller-scoped
 * `AuthGuard`: it resolves the user itself, and both share the answer through
 * `resolveRequestUser`.
 *
 * @see https://docs.nestjs.com/security/rate-limiting
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
    @InjectPinoLogger(UserThrottlerGuard.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
  ) {
    // Pass ThrottlerGuard dependencies (required even though we override getTracker)
    // These are used by the parent class for rate limit checks and reflection
    super(options, storageService, reflector);
  }

  /**
   * Leaves the `public` bucket only for requests whose token actually resolves
   * to a user.
   *
   * The bucket used to be skipped from the module config on the mere presence
   * of an `Authorization: Bearer ` header, which no one validated — any forged
   * value lifted the caller from 20 req/min to the 200 req/min authenticated
   * bucket. Resolution happens here rather than in a `skipIf`, which the
   * library calls synchronously, while resolving the user is not.
   */
  protected override async handleRequest(
    requestProps: ThrottlerRequest,
  ): Promise<boolean> {
    if (requestProps.throttler.name === PUBLIC_THROTTLER_NAME) {
      const req = requestProps.context.switchToHttp().getRequest<Request>();
      if (typeof req.auth?.extra?.userId === 'string') return true;
      if (await this.#resolveUserId(req)) return true;
    }

    return super.handleRequest(requestProps);
  }

  /** An auth failure never rejects here: the request is then limited by IP. */
  async #resolveUserId(req: Request): Promise<string | undefined> {
    try {
      const resolved = await resolveRequestUser(req, this.supabaseService);
      return resolved.status === 'authenticated' ? resolved.user.id : undefined;
    } catch (error) {
      // Debug, not warn: invalid tokens are noise.
      this.logger.debug(
        { err: error },
        'Failed to resolve user for throttling (falling back to IP-based)',
      );
      return undefined;
    }
  }

  /** `user:{userId}` when authenticated, the client IP otherwise. */
  protected override async getTracker(req: Request): Promise<string> {
    // Demo routes stay IP-keyed, always. POST /demo/session returns a working
    // Bearer token, so keying its bucket by that token lets a caller mint a
    // fresh empty bucket per demo user created — unbounded user creation from
    // one IP, defeating the `demo` / `demoUnverified` caps that the fail-open
    // Turnstile path names as its compensating control.
    if (isDemoPath(req.url)) {
      return this.#getClientIpTracker(req);
    }

    // Set only by the MCP SDK's verified-bearer middleware, never from a header/body.
    if (typeof req.auth?.extra?.userId === 'string') {
      return `user:${req.auth.extra.userId}`;
    }

    const userId = await this.#resolveUserId(req);
    if (userId) {
      return `user:${userId}`;
    }

    // Fall back to IP-based tracking for public/unauthenticated requests
    return this.#getClientIpTracker(req);
  }

  /**
   * Resolves the throttle key for unauthenticated requests to the real client IP.
   *
   * Behind Railway's edge proxy `req.ip` (and `super.getTracker`) would resolve
   * to the proxy address, collapsing every public request into one near-global
   * bucket. Railway always sets `X-Real-IP` to the real connecting client and
   * overwrites any client-supplied value (substituting `CF-Connecting-IP` when
   * the service sits behind Cloudflare), so it is the spoof-proof per-client key.
   *
   * We deliberately do NOT read `X-Forwarded-For`: its entries can be
   * client-supplied, which would let an attacker rotate the throttle key and
   * defeat per-IP limits. When `X-Real-IP` is absent (local/dev, no proxy) we
   * fall back to the base IP behaviour (`req.ip`).
   *
   * The value is validated as a real IPv4/IPv6 address before use. Deployments
   * where the header is not proxy-controlled would otherwise hand the caller a
   * free throttle key: any arbitrary string becomes a brand-new empty bucket,
   * so per-IP caps could be rotated away one request at a time.
   */
  async #getClientIpTracker(req: Request): Promise<string> {
    const clientIp = isRailwayProxyTrusted(process.env.RAILWAY_ENVIRONMENT_NAME)
      ? proxyClientIp(req)
      : undefined;
    if (clientIp) {
      return clientIp;
    }
    return super.getTracker(req);
  }
}
