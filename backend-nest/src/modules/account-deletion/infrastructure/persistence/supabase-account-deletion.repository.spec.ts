import { describe, expect, it, mock } from 'bun:test';
import type { SupabaseService } from '@modules/supabase/supabase.service';
import { fakeSupabase, query, row } from '@/test/fake-postgrest';
import { createMockPinoLogger, doubleOf } from '@/test/test-mocks';
import { SupabaseAccountDeletionRepository } from './supabase-account-deletion.repository';

function setup(serviceRole: object) {
  const logger = createMockPinoLogger();
  const repo = new SupabaseAccountDeletionRepository(
    doubleOf<SupabaseService>({
      getServiceRoleClient: () => serviceRole as never,
    }),
    logger,
  );
  return { repo, logger };
}

const withUsers = (users: object[]) => ({
  auth: {
    admin: { listUsers: async () => ({ data: { users }, error: null }) },
  },
});

describe('SupabaseAccountDeletionRepository', () => {
  describe('listExpiredScheduledUsers', () => {
    const NOW = new Date('2026-06-15T12:00:00Z');
    const FOUR_DAYS_AGO = '2026-06-11T12:00:00Z';

    it('returns only users whose grace period has expired', async () => {
      const { repo } = setup(
        withUsers([
          {
            id: 'expired',
            app_metadata: { scheduledDeletionAt: FOUR_DAYS_AGO },
          },
          {
            id: 'within-grace',
            app_metadata: { scheduledDeletionAt: '2026-06-14T12:00:00Z' },
          },
          { id: 'no-metadata', app_metadata: {} },
          {
            id: 'client-owned-date',
            user_metadata: { scheduledDeletionAt: FOUR_DAYS_AGO },
            app_metadata: {},
          },
        ]),
      );

      const users = await repo.listExpiredScheduledUsers(NOW);

      expect(users.map(({ id }) => id)).toEqual(['expired']);
    });

    it('warns and skips a user whose date is unreadable', async () => {
      const { repo, logger } = setup(
        withUsers([
          { id: 'bad', app_metadata: { scheduledDeletionAt: 'not-a-date' } },
        ]),
      );

      expect(await repo.listExpiredScheduledUsers(NOW)).toEqual([]);
      expect(logger.warn).toHaveBeenCalled();
    });

    it('fails when the users cannot be listed, so that the job raises its alert', async () => {
      const error = new Error('Auth API down');
      const { repo } = setup({
        auth: { admin: { listUsers: async () => ({ data: null, error }) } },
      });

      await expect(repo.listExpiredScheduledUsers(NOW)).rejects.toBe(error);
    });
  });

  describe('deleteUser', () => {
    const deleting = (error: Error | null) => {
      const deleteUser = mock(async (_id: string) => ({ error }));
      return { deleteUser, ...setup({ auth: { admin: { deleteUser } } }) };
    };

    it('deletes the user it is given', async () => {
      const { repo, deleteUser } = deleting(null);

      await repo.deleteUser('user-1');

      expect(deleteUser.mock.calls).toEqual([['user-1']]);
    });

    it('throws the error of a failed deletion', async () => {
      const error = new Error('boom');
      const { repo } = deleting(error);

      await expect(repo.deleteUser('user-1')).rejects.toBe(error);
    });
  });

  describe('listLinearIssues', () => {
    const withMessages = (...pages: ReturnType<typeof query>[]) =>
      setup(fakeSupabase({ user_suggestion: pages }).client);

    it("returns the user's Linear issues, by message id when no number was saved", async () => {
      const read = query(
        row([
          { id: 'message-1', linear_issue_id: 'PUL-500' },
          { id: 'message-2', linear_issue_id: null },
        ]),
      );
      const { repo } = withMessages(read);

      expect(await repo.listLinearIssues('user-1')).toEqual([
        { id: 'PUL-500', isConfirmed: true },
        { id: 'message-2', isConfirmed: false },
      ]);
      expect(read.argsOf('eq')).toEqual([['user_id', 'user-1']]);
    });

    it('reads past the 1000-row page limit', async () => {
      const issue = (i: number) => ({
        id: `message-${i}`,
        linear_issue_id: `PUL-${i}`,
      });
      const next = query(row([issue(1000)]));
      const { repo } = withMessages(
        query(row(Array.from({ length: 1000 }, (_, i) => issue(i)))),
        next,
      );

      const issues = await repo.listLinearIssues('user-1');

      expect(issues).toHaveLength(1001);
      expect(issues.at(-1)?.id).toBe('PUL-1000');
      expect(next.argsOf('range')).toEqual([[1000, 1999]]);
    });

    it('throws when the read fails', async () => {
      const error = new Error('read failed');
      const { repo } = withMessages(query(() => ({ data: null, error })));

      await expect(repo.listLinearIssues('user-1')).rejects.toBe(error);
    });
  });
});
