import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import {
  ACCOUNT_DELETION_REPOSITORY,
  type AccountDeletionRepositoryPort,
} from '../domain/ports/account-deletion-repository.port';
import {
  POSTHOG_PERSON_DELETION_PORT,
  type PostHogPersonDeletionPort,
} from '../domain/ports/posthog-person-deletion.port';
import {
  LINEAR_ISSUE_DELETION_PORT,
  type LinearIssueDeletionPort,
  type LinearIssueReference,
} from '../domain/ports/linear-issue-deletion.port';
import type { ScheduledDeletionUser } from '../domain/account-deletion.entity';

const SUMMARY_OP = 'accountDeletion.cleanup.summary';
const FATAL_OP = 'accountDeletion.cleanup.fatal';
const POSTHOG_FAILED_OP = 'accountDeletion.posthog.failed';
const LINEAR_FAILED_OP = 'accountDeletion.linear.failed';

interface CleanupSummary {
  op: typeof SUMMARY_OP;
  severity: 'critical' | 'normal';
  scheduledCount: number;
  deletedCount: number;
  failedCount: number;
  duration: number;
}

/**
 * Use case responsible for cleaning up accounts whose grace period has expired.
 *
 * Tables cleaned via CASCADE when the auth user is deleted:
 * - template (user_id) -> template_line (template_id)
 * - monthly_budget (user_id) -> budget_line (budget_id), transaction (budget_id)
 * - savings_goal (user_id)
 * - asset_category (user_id), asset (user_id), asset_snapshot (user_id),
 *   asset_transfer (user_id)
 * - user_suggestion (user_id): its Linear issues are read before the delete
 *   and removed from Linear after it
 *
 * Alerting: failure paths emit `severity: 'critical'` with `op` tag —
 * matchable in PostHog and structured logs to escalate RGPD-impacting
 * deletion failures (Art. 17).
 */
@Injectable()
export class CleanupExpiredDeletionsUseCase {
  constructor(
    @Inject(ACCOUNT_DELETION_REPOSITORY)
    private readonly repo: AccountDeletionRepositoryPort,
    @Inject(POSTHOG_PERSON_DELETION_PORT)
    private readonly posthog: PostHogPersonDeletionPort,
    @Inject(LINEAR_ISSUE_DELETION_PORT)
    private readonly linear: LinearIssueDeletionPort,
    @InjectPinoLogger(CleanupExpiredDeletionsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(): Promise<void> {
    const startTime = Date.now();
    this.logger.info('Starting scheduled account deletion cleanup job');

    try {
      const expiredUsers = await this.repo.listExpiredScheduledUsers(
        new Date(),
      );

      if (expiredUsers.length === 0) {
        this.logger.info('No expired scheduled deletions to process');
        return;
      }

      const deleteResults = await this.#deleteUsers(expiredUsers);
      this.#logSummary(deleteResults, expiredUsers.length, startTime);
    } catch (error) {
      this.logger.warn(
        {
          op: FATAL_OP,
          severity: 'critical',
          err: error,
          duration: Date.now() - startTime,
        },
        'Scheduled account deletion cleanup job failed — RGPD deletions may be delayed',
      );
    }
  }

  async #deleteUsers(
    users: ScheduledDeletionUser[],
  ): Promise<PromiseSettledResult<void>[]> {
    return Promise.allSettled(
      users.map(async (user) => {
        let linearIssues: LinearIssueReference[];
        try {
          // Read before the delete: the cascade removes the rows holding them.
          linearIssues = await this.repo.listLinearIssues(user.id);
          await this.repo.deleteUser(user.id);
        } catch (error) {
          this.logger.warn(
            { userId: user.id, err: error },
            'Failed to delete scheduled account',
          );
          throw error;
        }

        this.logger.info(
          { userId: user.id },
          'Scheduled account deleted successfully',
        );

        try {
          await this.#deletePostHogPerson(user.id);
          await this.#deleteLinearIssues(user.id, linearIssues);
        } catch (error) {
          this.logger.warn(
            { userId: user.id, err: error },
            'Post-deletion side-effect failed unexpectedly',
          );
        }
      }),
    );
  }

  async #deletePostHogPerson(userId: string): Promise<void> {
    const result = await this.posthog.deletePerson(userId);

    if (result.ok || result.reason === 'disabled') {
      return;
    }

    this.logger.warn(
      {
        op: POSTHOG_FAILED_OP,
        severity: 'critical',
        userId,
        reason: result.reason,
        statusCode: result.statusCode,
      },
      'PostHog person deletion failed — RGPD Art.17 manual follow-up may be required',
    );
  }

  async #deleteLinearIssues(
    userId: string,
    issues: LinearIssueReference[],
  ): Promise<void> {
    if (issues.length === 0) return;
    const result = await this.linear.deleteIssues(issues);
    if (result.ok) return;

    // A confirmed ticket was created with a key: no key now means it was
    // removed, and the ticket still holds the user's email. The others most
    // likely never existed, so they raise no alert without a key.
    const linearIssueIds =
      result.reason === 'disabled'
        ? issues.filter((issue) => issue.isConfirmed).map((issue) => issue.id)
        : result.failedIssueIds;
    if (linearIssueIds.length === 0) return;

    this.logger.warn(
      {
        op: LINEAR_FAILED_OP,
        severity: 'critical',
        userId,
        linearIssueIds,
      },
      'Linear issue deletion failed — delete these issues by hand (RGPD Art.17)',
    );
  }

  #logSummary(
    deleteResults: PromiseSettledResult<void>[],
    scheduledCount: number,
    startTime: number,
  ): void {
    const deletedCount = deleteResults.filter(
      (r) => r.status === 'fulfilled',
    ).length;
    const failedCount = deleteResults.filter(
      (r) => r.status === 'rejected',
    ).length;

    const summary: CleanupSummary = {
      op: SUMMARY_OP,
      severity: failedCount > 0 ? 'critical' : 'normal',
      scheduledCount,
      deletedCount,
      failedCount,
      duration: Date.now() - startTime,
    };

    if (failedCount > 0) {
      this.logger.warn(
        summary,
        'Scheduled account deletion cleanup completed with failures — RGPD escalation needed',
      );
      return;
    }

    this.logger.info(
      summary,
      'Scheduled account deletion cleanup job completed',
    );
  }
}
