import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { SupabaseService } from '@modules/supabase/supabase.service';
import {
  fetchAllPages,
  listAllAuthUsers,
} from '@common/utils/postgrest-pagination';
import { AccountDeletionInvariants } from '../../domain/account-deletion.invariants';
import type { LinearIssueReference } from '../../domain/account-deletion.entity';

@Injectable()
export class SupabaseAccountDeletionRepository {
  constructor(
    private readonly supabaseService: SupabaseService,
    @InjectPinoLogger(SupabaseAccountDeletionRepository.name)
    private readonly logger: InfoLogger,
  ) {}

  async listExpiredScheduledUsers(now: Date): Promise<{ id: string }[]> {
    const users = await listAllAuthUsers(
      this.supabaseService.getServiceRoleClient().auth.admin,
    );
    return users.filter((user) => {
      const scheduledAt = AccountDeletionInvariants.parseScheduledDate(
        user.app_metadata?.scheduledDeletionAt,
      );
      if (!scheduledAt) {
        if (user.app_metadata?.scheduledDeletionAt !== undefined) {
          this.logger.warn(
            {
              userId: user.id,
              scheduledAt: user.app_metadata?.scheduledDeletionAt,
            },
            'Invalid scheduledDeletionAt date format',
          );
        }
        return false;
      }
      return AccountDeletionInvariants.isGracePeriodExpired(scheduledAt, now);
    });
  }

  /**
   * Delete a single user by id via the admin API.
   * Cascades related rows in `template`, `monthly_budget`, `transaction`,
   * `savings_goal`, etc. via FK ON DELETE CASCADE.
   */
  async deleteUser(userId: string): Promise<void> {
    const adminClient = this.supabaseService.getServiceRoleClient();
    const { error } = await adminClient.auth.admin.deleteUser(userId);
    if (error) throw error;
  }

  /** One Linear issue per suggestion of the user, confirmed or not. */
  async listLinearIssues(userId: string): Promise<LinearIssueReference[]> {
    const client = this.supabaseService.getServiceRoleClient();
    const rows = await fetchAllPages((from, to) =>
      client
        .from('user_suggestion')
        .select('id, linear_issue_id')
        .eq('user_id', userId)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map((row) => ({
      id: row.linear_issue_id ?? row.id,
      isConfirmed: row.linear_issue_id !== null,
    }));
  }
}
