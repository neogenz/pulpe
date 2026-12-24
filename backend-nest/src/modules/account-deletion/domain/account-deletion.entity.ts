/**
 * Grace period in days before an account scheduled for deletion is actually removed.
 * Provides a buffer for users to contact support if they change their mind,
 * and ensures compliance with data retention best practices.
 */
export const GRACE_PERIOD_DAYS = 3;

export interface ScheduledDeletionUser {
  id: string;
  email?: string;
  app_metadata?: {
    scheduledDeletionAt?: string;
  };
}

export interface LinearIssueReference {
  /** Issue number (`PUL-123`), or the message id used as the issue id at creation. */
  id: string;
  /** False when no number was saved: the issue may never have been created. */
  isConfirmed: boolean;
}

export type LinearIssueDeletionResult =
  | { ok: true }
  | { ok: false; reason: 'disabled' }
  | { ok: false; reason: 'failed'; failedIssueIds: string[] };

export type PostHogDeletionReason = 'disabled' | 'http_error' | 'timeout';

export type PostHogDeletionResult =
  | { ok: true; statusCode: number }
  | { ok: false; reason: PostHogDeletionReason; statusCode?: number };
