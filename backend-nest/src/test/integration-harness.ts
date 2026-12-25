import { afterAll, beforeAll, describe, setDefaultTimeout } from 'bun:test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ensureSupabaseAvailable,
  IS_DEDICATED_INTEGRATION_RUN,
  isLocalStackRunning,
  type SupabaseEnv,
} from './local-supabase';
import { createMockAuthenticatedUser } from './test-mocks';

/** A signed-in user: its client goes through row level security, like the API. */
export interface DatabaseUser {
  id: string;
  client: SupabaseClient<Database>;
  authUser: AuthenticatedUser;
  provider: AuthenticatedSupabaseProvider;
}

export class TestDatabase {
  env!: SupabaseEnv;
  /** The service role: skips row level security. */
  admin!: SupabaseClient<Database>;
  readonly #userIds: string[] = [];

  async connect(): Promise<void> {
    this.env = await ensureSupabaseAvailable();
    this.admin = createClient<Database>(
      this.env.apiUrl,
      this.env.serviceRoleKey,
    );
  }

  /** Creates a user nobody else uses, deleted with its rows after the suite. */
  async user(appMetadata: Record<string, string> = {}): Promise<DatabaseUser> {
    const credentials = {
      email: `integration-${crypto.randomUUID()}@test.local`,
      password: 'test-password-123',
    };
    const { data, error } = await this.admin.auth.admin.createUser({
      ...credentials,
      email_confirm: true,
      app_metadata: appMetadata,
    });
    if (error) throw error;
    const { id } = data.user;
    this.#userIds.push(id);
    const client = createClient<Database>(this.env.apiUrl, this.env.anonKey);
    const signIn = await client.auth.signInWithPassword(credentials);
    if (signIn.error) throw signIn.error;
    const authUser = createMockAuthenticatedUser({
      id,
      email: credentials.email,
      accessToken: signIn.data.session.access_token,
    });
    const provider = {
      client,
      user: authUser,
    } as AuthenticatedSupabaseProvider;
    return { id, client, authUser, provider };
  }

  async dispose(): Promise<void> {
    for (const id of this.#userIds) {
      const { error } = await this.admin.auth.admin.deleteUser(id);
      // 404: the test deleted the account itself.
      if (error && error.status !== 404) throw error;
    }
  }
}

/**
 * A suite on the local Supabase. Without a local stack it shows as skipped,
 * except on the dedicated run (`bun run test:integration`), where it fails.
 */
export function describeWithDatabase(
  name: string,
  body: (db: TestDatabase) => void,
): void {
  describe.skipIf(!IS_DEDICATED_INTEGRATION_RUN && !isLocalStackRunning())(
    name,
    () => {
      setDefaultTimeout(30_000);
      const db = new TestDatabase();
      beforeAll(() => db.connect());
      body(db);
      // Last, because Bun runs these hooks in order: the ones of the suite still need its users.
      afterAll(() => db.dispose());
    },
  );
}

/** The data of a query, or its error thrown, so that a refused seed never goes unnoticed. */
export async function ok<T>(
  query: PromiseLike<{ data: T; error: unknown }>,
): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw error;
  return data as NonNullable<T>;
}
