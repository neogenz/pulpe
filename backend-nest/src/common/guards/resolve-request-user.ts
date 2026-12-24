import type { Request } from 'express';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { resolvePayDayOfMonth } from '@common/utils/pay-day';
import type { SupabaseService } from '@modules/supabase/supabase.service';

export type RequestUser =
  | { status: 'authenticated'; user: Omit<AuthenticatedUser, 'clientKey'> }
  | { status: 'invalid' }
  | { status: 'blocked' };

const settled = new WeakMap<Request, RequestUser>();

export function bearerToken(request: Request): string | undefined {
  const [type, token] = request.headers?.authorization?.split(' ') ?? [];
  return type === 'Bearer' ? token : undefined;
}

/**
 * Who the request's token belongs to, asked once for UserThrottlerGuard and
 * AuthGuard together.
 */
export async function resolveRequestUser(
  request: Request,
  supabaseService: SupabaseService,
): Promise<RequestUser> {
  const known = settled.get(request);
  if (known) return known;

  const token = bearerToken(request);
  if (!token) return { status: 'invalid' };

  const {
    data: { user },
    error,
  } = await supabaseService.createAuthenticatedClient(token).auth.getUser();

  // getUser returns network and 5xx failures instead of throwing them: they say
  // nothing about the token, so the next guard must ask again.
  if (error && !isDefiniteRefusal(error.status)) return { status: 'invalid' };

  const resolved: RequestUser =
    error || !user
      ? { status: 'invalid' }
      : user.app_metadata?.scheduledDeletionAt
        ? { status: 'blocked' }
        : {
            status: 'authenticated',
            user: {
              id: user.id,
              email: user.email ?? '',
              firstName: user.user_metadata?.firstName,
              lastName: user.user_metadata?.lastName,
              payDayOfMonth: resolvePayDayOfMonth(user.user_metadata),
              currency: user.user_metadata?.currency,
              accessToken: token,
            },
          };
  settled.set(request, resolved);
  return resolved;
}

const isDefiniteRefusal = (status: number | undefined): boolean =>
  status !== undefined && status >= 400 && status < 500 && status !== 429;
