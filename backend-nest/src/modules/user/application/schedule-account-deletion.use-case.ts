import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import { SupabaseUserRepository } from '../infrastructure/persistence/supabase-user.repository';
import { RevokeConnectionUseCase } from '@modules/mcp/application/revoke-connection.use-case';
import type { ScheduledAccountDeletion } from '../domain/user.entity';

/**
 * `DELETE /users/account` — schedules deletion in `app_metadata` and signs
 * the user out globally. Idempotent: returns the existing
 * `scheduledDeletionAt` if already set, without re-scheduling but still
 * triggering the global sign-out.
 *
 * Order matters: schedule FIRST. If signOut fails afterwards, the user stays
 * scheduled (eventual consistency); if we signed out first and then failed
 * to schedule, the user would be locked out without a deletion record.
 */
@Injectable()
export class ScheduleAccountDeletionUseCase {
  constructor(
    private readonly repo: SupabaseUserRepository,
    @Inject(ENCRYPTION_PORT)
    private readonly encryption: EncryptionPort,
    private readonly agentConnections: RevokeConnectionUseCase,
    @InjectPinoLogger(ScheduleAccountDeletionUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(user: AuthenticatedUser): Promise<ScheduledAccountDeletion> {
    const keyIsValid = await this.encryption.verifyExistingKeyCheck(
      user.id,
      user.clientKey,
    );
    if (!keyIsValid) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED,
      );
    }

    const result = await this.repo.scheduleDeletion(user.id);
    // Before the global sign-out: the grant API needs a live user token.
    await this.agentConnections.revokeAll(user.id, user.accessToken);
    await this.repo.signOutGlobally(user.accessToken);

    this.logger.info(
      {
        userId: user.id,
        operation: 'user.scheduleDeletion',
        alreadyScheduled: result.alreadyScheduled,
      },
      result.alreadyScheduled
        ? 'Account deletion already scheduled, signing out'
        : 'Account deletion scheduled',
    );

    return {
      scheduledDeletionAt: result.scheduledDeletionAt,
      alreadyScheduled: result.alreadyScheduled,
    };
  }
}
