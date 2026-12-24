import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { fetchAllPages } from '@common/utils/postgrest-pagination';
import { AccountDeletionInvariants } from '../../domain/account-deletion.invariants';
import type {
  ScheduledDeletionUser,
  LinearIssueReference,
} from '../../domain/account-deletion.entity';

const PER_PAGE = 1000;
const MAX_PAGES = 100;

@Injectable()
export class SupabaseAccountDeletionRepository {
  constructor(
    private readonly supabaseService: SupabaseService,
    @InjectPinoLogger(SupabaseAccountDeletionRepository.name)
    private readonly logger: InfoLogger,
  ) {}

  /**
   * List users whose grace period has expired (relative to `now`).
   * Implementations are expected to scan all users via the admin API
   * and filter those whose `app_metadata.scheduledDeletionAt + grace`
   * has passed.
   */
  async listExpiredScheduledUsers(now: Date): Promise<ScheduledDeletionUser[]> {
    const adminClient = this.supabaseService.getServiceRoleClient();
    const expiredUsers: ScheduledDeletionUser[] = [];
    let page = 1;

    while (page <= MAX_PAGES) {
      const { data, error } = await adminClient.auth.admin.listUsers({
        page,
        perPage: PER_PAGE,
      });

      if (error) {
        this.logger.warn(
          { err: error, page },
          'Failed to list users for scheduled deletion cleanup',
        );
        break;
      }

      const usersOnPage = (data?.users ?? []) as ScheduledDeletionUser[];
      expiredUsers.push(...this.#filterExpired(usersOnPage, now));

      if (usersOnPage.length < PER_PAGE) break;
      page += 1;
    }

    return expiredUsers;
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

  #filterExpired(
    users: ScheduledDeletionUser[],
    now: Date,
  ): ScheduledDeletionUser[] {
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
}
