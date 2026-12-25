import { describe, it, expect, mock } from 'bun:test';
import type { SupabaseAccountDeletionRepository } from '../infrastructure/persistence/supabase-account-deletion.repository';
import type { HttpPostHogPersonDeletionAdapter } from '../infrastructure/posthog/http-posthog-person-deletion.adapter';
import type { HttpLinearIssueDeletionAdapter } from '../infrastructure/linear/http-linear-issue-deletion.adapter';
import type {
  LinearIssueReference,
  PostHogDeletionResult,
} from '../domain/account-deletion.entity';
import { CleanupExpiredDeletionsUseCase } from './cleanup-expired-deletions.use-case';
import { createMockPinoLogger } from '@/test/test-mocks';

const findLogCall = (calls: unknown[][], op: string): unknown[] | undefined =>
  calls.find(
    ([payload]) =>
      typeof payload === 'object' &&
      payload !== null &&
      'op' in payload &&
      (payload as { op: unknown }).op === op,
  );

const confirmed = (id: string): LinearIssueReference => ({
  id,
  isConfirmed: true,
});
const unconfirmed = (id: string): LinearIssueReference => ({
  id,
  isConfirmed: false,
});

function build() {
  const mockRepo = {
    listExpiredScheduledUsers: mock(
      async (): Promise<{ id: string; email: string }[]> => [],
    ),
    deleteUser: mock(async (_userId: string) => {}),
    listLinearIssues: mock(async (): Promise<LinearIssueReference[]> => []),
  };
  const mockLinear = { deleteIssues: mock(async () => ({ ok: true })) };
  const mockPosthog = {
    deletePerson: mock(
      async (): Promise<PostHogDeletionResult> => ({
        ok: true,
        statusCode: 202,
      }),
    ),
  };
  const mockLogger = createMockPinoLogger();
  const useCase = new CleanupExpiredDeletionsUseCase(
    mockRepo as unknown as SupabaseAccountDeletionRepository,
    mockPosthog as unknown as HttpPostHogPersonDeletionAdapter,
    mockLinear as unknown as HttpLinearIssueDeletionAdapter,
    mockLogger,
  );
  return { mockRepo, mockLinear, mockPosthog, mockLogger, useCase };
}

describe('CleanupExpiredDeletionsUseCase', () => {
  describe('execute', () => {
    it('returns early without deleting when no users are expired', async () => {
      const { mockRepo, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => []);

      await useCase.execute();

      expect(mockRepo.deleteUser).not.toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith(
        'No expired scheduled deletions to process',
      );
    });

    it('deletes every expired user returned by the repository', async () => {
      const { mockRepo, useCase } = build();

      const expiredUsers = [
        { id: 'user-1', email: 'a@example.com' },
        { id: 'user-2', email: 'b@example.com' },
      ];
      mockRepo.listExpiredScheduledUsers = mock(async () => expiredUsers);

      await useCase.execute();

      expect(mockRepo.deleteUser).toHaveBeenCalledWith('user-1');
      expect(mockRepo.deleteUser).toHaveBeenCalledWith('user-2');
    });

    it('continues processing remaining users when one deletion fails', async () => {
      const { mockRepo, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
        { id: 'user-2', email: 'b@example.com' },
        { id: 'user-3', email: 'c@example.com' },
      ]);
      mockRepo.deleteUser = mock(async (userId: string) => {
        if (userId === 'user-2') throw new Error('Delete failed');
      });

      await expect(useCase.execute()).resolves.toBeUndefined();

      expect(mockRepo.deleteUser).toHaveBeenCalledTimes(3);
    });

    it('logs summary with severity=critical and failed count when any deletion fails', async () => {
      const { mockRepo, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
        { id: 'user-2', email: 'b@example.com' },
      ]);
      mockRepo.deleteUser = mock(async (userId: string) => {
        if (userId === 'user-2') throw new Error('Delete failed');
      });

      await useCase.execute();

      const summaryWarnCall = findLogCall(
        mockLogger.warn.mock.calls,
        'accountDeletion.cleanup.summary',
      );
      expect(summaryWarnCall).toBeDefined();
      const [payload] = summaryWarnCall!;
      const p = payload as {
        severity: string;
        failedCount: number;
        deletedCount: number;
        scheduledCount: number;
      };
      expect(p.severity).toBe('critical');
      expect(p.failedCount).toBe(1);
      expect(p.deletedCount).toBe(1);
      expect(p.scheduledCount).toBe(2);
    });

    it('logs summary with severity=normal at info level when all deletions succeed', async () => {
      const { mockRepo, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
        { id: 'user-2', email: 'b@example.com' },
      ]);

      await useCase.execute();

      const summaryInfoCall = findLogCall(
        mockLogger.info.mock.calls,
        'accountDeletion.cleanup.summary',
      );
      expect(summaryInfoCall).toBeDefined();
      const [payload] = summaryInfoCall!;
      const p = payload as {
        severity: string;
        failedCount: number;
        deletedCount: number;
        scheduledCount: number;
      };
      expect(p.severity).toBe('normal');
      expect(p.failedCount).toBe(0);
      expect(p.deletedCount).toBe(2);
      expect(p.scheduledCount).toBe(2);
    });

    it('does not throw when listExpiredScheduledUsers fails (cron resilience)', async () => {
      const { mockRepo, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => {
        throw new Error('Auth API unavailable');
      });

      await expect(useCase.execute()).resolves.toBeUndefined();
    });

    it('logs catch-all failure with severity=critical and op tag for alerting', async () => {
      const { mockRepo, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => {
        throw new Error('Auth API unavailable');
      });

      await useCase.execute();

      const failureWarnCall = findLogCall(
        mockLogger.warn.mock.calls,
        'accountDeletion.cleanup.fatal',
      );
      expect(failureWarnCall).toBeDefined();
      const [payload] = failureWarnCall!;
      const p = payload as { severity: string; err: unknown };
      expect(p.severity).toBe('critical');
      expect(p.err).toBeInstanceOf(Error);
    });

    it('calls PostHog deletePerson once per successfully deleted user', async () => {
      const { mockRepo, mockPosthog, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
        { id: 'user-2', email: 'b@example.com' },
      ]);

      await useCase.execute();

      expect(mockPosthog.deletePerson).toHaveBeenCalledTimes(2);
      expect(mockPosthog.deletePerson).toHaveBeenCalledWith('user-1');
      expect(mockPosthog.deletePerson).toHaveBeenCalledWith('user-2');
    });

    it('emits a critical warn but does not roll back Supabase delete when PostHog fails', async () => {
      const { mockRepo, mockPosthog, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
      ]);
      mockPosthog.deletePerson = mock(async () => ({
        ok: false,
        reason: 'http_error' as const,
        statusCode: 500,
      }));

      await useCase.execute();

      expect(mockRepo.deleteUser).toHaveBeenCalledWith('user-1');
      const posthogFailedWarn = findLogCall(
        mockLogger.warn.mock.calls,
        'accountDeletion.posthog.failed',
      );
      expect(posthogFailedWarn).toBeDefined();
      const [payload] = posthogFailedWarn!;
      const p = payload as {
        severity: string;
        userId: string;
        reason: string;
        statusCode: number;
      };
      expect(p.severity).toBe('critical');
      expect(p.userId).toBe('user-1');
      expect(p.reason).toBe('http_error');
      expect(p.statusCode).toBe(500);

      const summaryInfoCall = findLogCall(
        mockLogger.info.mock.calls,
        'accountDeletion.cleanup.summary',
      );
      expect(summaryInfoCall).toBeDefined();
      const [summary] = summaryInfoCall!;
      const s = summary as { deletedCount: number; failedCount: number };
      expect(s.deletedCount).toBe(1);
      expect(s.failedCount).toBe(0);
    });

    it('silently skips PostHog warn when integration is disabled', async () => {
      const { mockRepo, mockPosthog, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
      ]);
      mockPosthog.deletePerson = mock(async () => ({
        ok: false,
        reason: 'disabled' as const,
      }));

      await useCase.execute();

      expect(mockRepo.deleteUser).toHaveBeenCalledWith('user-1');
      const posthogFailedWarn = findLogCall(
        mockLogger.warn.mock.calls,
        'accountDeletion.posthog.failed',
      );
      expect(posthogFailedWarn).toBeUndefined();
    });

    it('counts Supabase deletion as fulfilled even when the PostHog adapter unexpectedly throws', async () => {
      const { mockRepo, mockPosthog, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
      ]);
      mockPosthog.deletePerson = mock(async () => {
        throw new Error('boom');
      });

      await useCase.execute();

      expect(mockRepo.deleteUser).toHaveBeenCalledWith('user-1');

      const summaryInfoCall = findLogCall(
        mockLogger.info.mock.calls,
        'accountDeletion.cleanup.summary',
      );
      expect(summaryInfoCall).toBeDefined();
      const [summary] = summaryInfoCall!;
      const s = summary as { deletedCount: number; failedCount: number };
      expect(s.deletedCount).toBe(1);
      expect(s.failedCount).toBe(0);

      const sideEffectWarn = mockLogger.warn.mock.calls.find(
        ([, message]) =>
          typeof message === 'string' &&
          message === 'Post-deletion side-effect failed unexpectedly',
      );
      expect(sideEffectWarn).toBeDefined();
    });

    it("reads the user's Linear issues before the delete and removes them after", async () => {
      const { mockRepo, mockLinear, useCase } = build();

      const steps: string[] = [];
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
      ]);
      mockRepo.listLinearIssues = mock(async () => {
        steps.push('read');
        return [confirmed('PUL-500'), unconfirmed('message-2')];
      });
      mockRepo.deleteUser = mock(async () => {
        steps.push('delete user');
      });
      mockLinear.deleteIssues = mock(async () => {
        steps.push('delete issues');
        return { ok: true };
      });

      await useCase.execute();

      expect(steps).toEqual(['read', 'delete user', 'delete issues']);
      expect(mockRepo.listLinearIssues).toHaveBeenCalledWith('user-1');
      expect(mockLinear.deleteIssues).toHaveBeenCalledWith([
        confirmed('PUL-500'),
        unconfirmed('message-2'),
      ]);
    });

    it('calls Linear only for users who have issues', async () => {
      const { mockRepo, mockLinear, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
      ]);

      await useCase.execute();

      expect(mockLinear.deleteIssues).not.toHaveBeenCalled();
    });

    it('keeps the account when its Linear issues cannot be read, so the next run retries', async () => {
      const { mockRepo, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
      ]);
      mockRepo.listLinearIssues = mock(async () => {
        throw new Error('read failed');
      });

      await useCase.execute();

      expect(mockRepo.deleteUser).not.toHaveBeenCalled();
      const summaryWarnCall = findLogCall(
        mockLogger.warn.mock.calls,
        'accountDeletion.cleanup.summary',
      );
      expect((summaryWarnCall![0] as { failedCount: number }).failedCount).toBe(
        1,
      );
    });

    it('emits a critical warn naming the issues left in Linear', async () => {
      const { mockRepo, mockLinear, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
      ]);
      mockRepo.listLinearIssues = mock(async () => [
        confirmed('PUL-500'),
        unconfirmed('message-2'),
      ]);
      mockLinear.deleteIssues = mock(async () => ({
        ok: false,
        reason: 'failed' as const,
        failedIssueIds: ['message-2'],
      }));

      await useCase.execute();

      const linearFailedWarn = findLogCall(
        mockLogger.warn.mock.calls,
        'accountDeletion.linear.failed',
      );
      expect(linearFailedWarn![0]).toEqual({
        op: 'accountDeletion.linear.failed',
        severity: 'critical',
        userId: 'user-1',
        linearIssueIds: ['message-2'],
      });
    });

    it('names only the confirmed issues when the key is gone', async () => {
      const { mockRepo, mockLinear, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
      ]);
      mockRepo.listLinearIssues = mock(async () => [
        confirmed('PUL-500'),
        unconfirmed('message-2'),
      ]);
      mockLinear.deleteIssues = mock(async () => ({
        ok: false,
        reason: 'disabled' as const,
      }));

      await useCase.execute();

      expect(mockRepo.deleteUser).toHaveBeenCalledWith('user-1');
      const linearFailedWarn = findLogCall(
        mockLogger.warn.mock.calls,
        'accountDeletion.linear.failed',
      );
      expect(
        (linearFailedWarn![0] as { linearIssueIds: string[] }).linearIssueIds,
      ).toEqual(['PUL-500']);
    });

    it('raises no alert without a key when no issue was ever confirmed', async () => {
      const { mockRepo, mockLinear, mockLogger, useCase } = build();
      mockRepo.listExpiredScheduledUsers = mock(async () => [
        { id: 'user-1', email: 'a@example.com' },
      ]);
      mockRepo.listLinearIssues = mock(async () => [unconfirmed('message-1')]);
      mockLinear.deleteIssues = mock(async () => ({
        ok: false,
        reason: 'disabled' as const,
      }));

      await useCase.execute();

      expect(mockRepo.deleteUser).toHaveBeenCalledWith('user-1');
      expect(mockLogger.warn).not.toHaveBeenCalled();
    });
  });
});
