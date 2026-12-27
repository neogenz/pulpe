import type { User } from '@supabase/supabase-js';
import type { Request } from 'express';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { resolvePayDayOfMonth } from '@common/utils/pay-day';
import type {
  AuthenticatedSupabaseClient,
  SupabaseService,
} from '@modules/supabase/supabase.service';

/** Without the vault key: each guard adds the one it read. */
type UserWithoutKey = Omit<AuthenticatedUser, 'clientKey'>;

export type RequestUser =
  | {
      status: 'authenticated';
      user: UserWithoutKey;
      supabase: AuthenticatedSupabaseClient;
    }
  | { status: 'invalid' }
  | { status: 'blocked' };

const settled = new WeakMap<Request, RequestUser>();

export function bearerToken(request: Request): string | undefined {
  const [type, token] = request.headers?.authorization?.split(' ') ?? [];
  return type === 'Bearer' ? token : undefined;
}

export const toAuthenticatedUser = (
  user: User,
  accessToken: string,
): UserWithoutKey => ({
  id: user.id,
  email: user.email ?? '',
  firstName: user.user_metadata?.firstName,
  lastName: user.user_metadata?.lastName,
  payDayOfMonth: resolvePayDayOfMonth(user.user_metadata),
  currency: user.user_metadata?.currency,
  accessToken,
});

/**
 * Who the request's token belongs to and the client that carries it, asked once
 * for UserThrottlerGuard and AuthGuard together.
 */
export async function resolveRequestUser(
  request: Request,
  supabaseService: SupabaseService,
): Promise<RequestUser> {
  const known = settled.get(request);
  if (known) return known;

  const token = bearerToken(request);
  if (!token) return { status: 'invalid' };

  const supabase = supabaseService.createAuthenticatedClient(token);
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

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
            user: toAuthenticatedUser(user, token),
            supabase,
          };
  settled.set(request, resolved);
  return resolved;
}

const isDefiniteRefusal = (status: number | undefined): boolean =>
  status !== undefined && status >= 400 && status < 500 && status !== 429;
