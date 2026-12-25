import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseUserRepository } from '../infrastructure/persistence/supabase-user.repository';
import { RevokeConnectionUseCase } from '@modules/mcp/application/revoke-connection.use-case';

/**
 * `DELETE /users/account` — schedules deletion in `app_metadata` and signs
 * the user out globally. AuthGuard has already checked the key, and refuses
 * an account whose deletion is scheduled.
 *
 * Order matters: schedule FIRST. If signOut fails afterwards, the user stays
 * scheduled (eventual consistency); if we signed out first and then failed
 * to schedule, the user would be locked out without a deletion record.
 */
@Injectable()
export class ScheduleAccountDeletionUseCase {
  constructor(
    private readonly repo: SupabaseUserRepository,
    private readonly agentConnections: RevokeConnectionUseCase,
    @InjectPinoLogger(ScheduleAccountDeletionUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /** Returns the date written on the account. */
  async execute(user: AuthenticatedUser): Promise<string> {
    const scheduledDeletionAt = await this.repo.scheduleDeletion(user.id);
    // Before the global sign-out: the grant API needs a live user token.
    await this.agentConnections.revokeAll(user.id, user.accessToken);
    await this.repo.signOutGlobally(user.accessToken);

    this.logger.info(
      { userId: user.id, operation: 'user.scheduleDeletion' },
      'Account deletion scheduled',
    );

    return scheduledDeletionAt;
  }
}
