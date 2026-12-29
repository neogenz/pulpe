import { Injectable } from '@nestjs/common';
import type { Session } from '@supabase/supabase-js';
import { ClsService } from 'nestjs-cls';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { randomUUID } from 'node:crypto';
import { queryFailed } from '@common/exceptions/query-failed';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { listAllAuthUsers } from '@common/utils/postgrest-pagination';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { DEMO_CLIENT_KEY_BUFFER } from '@modules/encryption/domain/encryption.constants';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';

@Injectable()
export class SupabaseDemoCredentialsAdapter {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cls: ClsService,
    @InjectPinoLogger(SupabaseDemoCredentialsAdapter.name)
    private readonly logger: InfoLogger,
  ) {}

  generateCredentials(): { email: string; password: string } {
    return {
      email: `demo-${randomUUID()}@pulpe.app`,
      password: randomUUID(),
    };
  }

  /** @returns the id of the account. */
  async createDemoUser(email: string, password: string): Promise<string> {
    const adminClient = this.supabaseService.getServiceRoleClient();

    const { data: authData, error: createError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          is_demo: true,
          created_at: new Date().toISOString(),
          name: 'Utilisateur de test',
        },
      });

    if (createError || !authData.user) {
      throw queryFailed(ERROR_DEFINITIONS.INTERNAL_SERVER, createError, {
        operation: 'createDemoUser',
        step: 'create_user',
      });
    }

    this.logger.info(
      { operation: 'createDemoUser', userId: authData.user.id },
      'Demo user created',
    );

    return authData.user.id;
  }

  async signInDemoUser(email: string, password: string): Promise<Session> {
    const adminClient = this.supabaseService.getServiceRoleClient();

    const { data: signInData, error: signInError } =
      await adminClient.auth.signInWithPassword({ email, password });

    if (signInError || !signInData.session) {
      throw queryFailed(ERROR_DEFINITIONS.INTERNAL_SERVER, signInError, {
        operation: 'signInDemoUser',
        step: 'sign_in',
      });
    }

    return signInData.session;
  }

  /**
   * Makes the demo user the request's authenticated user, as AuthGuard does for
   * a real one. `/demo/session` is public, yet the seed calls other modules'
   * use cases (balance recalculation) that read the user and client from it.
   */
  bindDemoUserToRequest(
    userId: string,
    email: string,
    accessToken: string,
  ): void {
    const user: AuthenticatedUser = {
      id: userId,
      email,
      accessToken,
      clientKey: DEMO_CLIENT_KEY_BUFFER,
      payDayOfMonth: null,
    };
    this.cls.set('user', user);
    this.cls.set(
      'supabase',
      this.supabaseService.createAuthenticatedClient(accessToken),
    );
  }

  async deleteUser(userId: string): Promise<void> {
    const adminClient = this.supabaseService.getServiceRoleClient();
    await adminClient.auth.admin.deleteUser(userId);
  }

  async listExpiredDemoUsers(cutoffTime: Date): Promise<{ id: string }[]> {
    const users = await listAllAuthUsers(
      this.supabaseService.getServiceRoleClient().auth.admin,
    );
    return users.filter(
      (user) =>
        user.user_metadata?.is_demo === true &&
        new Date(user.created_at) < cutoffTime,
    );
  }

  /** @returns how many accounts were deleted. */
  async bulkDeleteUsers(userIds: string[]): Promise<number> {
    const { admin } = this.supabaseService.getServiceRoleClient().auth;
    const answers = await Promise.allSettled(
      userIds.map((userId) => admin.deleteUser(userId)),
    );
    return answers.filter(
      (answer) => answer.status === 'fulfilled' && !answer.value.error,
    ).length;
  }
}
