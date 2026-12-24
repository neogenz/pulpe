import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { Test, type TestingModule } from '@nestjs/testing';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { SupabaseAccountDeletionRepository } from './supabase-account-deletion.repository';

describe('SupabaseAccountDeletionRepository', () => {
  let repo: SupabaseAccountDeletionRepository;
  let supabaseService: SupabaseService;
  let mockLogger: {
    info: ReturnType<typeof mock>;
    warn: ReturnType<typeof mock>;
  };

  beforeEach(async () => {
    mockLogger = { info: mock(() => {}), warn: mock(() => {}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SupabaseAccountDeletionRepository,
        {
          provide: SupabaseService,
          useValue: {
            getServiceRoleClient: mock() as ReturnType<typeof mock>,
          },
        },
        {
          provide: getLoggerToken(SupabaseAccountDeletionRepository.name),
          useValue: mockLogger,
        },
      ],
    }).compile();

    repo = module.get(SupabaseAccountDeletionRepository);
    supabaseService = module.get(SupabaseService);
  });

  describe('listExpiredScheduledUsers', () => {
    it('returns only users whose grace period has expired', async () => {
      const now = new Date();
      const fourDaysAgo = new Date(
        now.getTime() - 4 * 24 * 60 * 60 * 1000,
      ).toISOString();
      const oneDayAgo = new Date(
        now.getTime() - 1 * 24 * 60 * 60 * 1000,
      ).toISOString();

      const mockUsers = [
        { id: 'expired', app_metadata: { scheduledDeletionAt: fourDaysAgo } },
        {
          id: 'within-grace',
          app_metadata: { scheduledDeletionAt: oneDayAgo },
        },
        { id: 'no-metadata', app_metadata: {} },
        {
          id: 'client-owned-date',
          user_metadata: { scheduledDeletionAt: fourDaysAgo },
          app_metadata: {},
        },
      ];

      const adminClient = {
        auth: {
          admin: {
            listUsers: mock(() =>
              Promise.resolve({ data: { users: mockUsers }, error: null }),
            ),
          },
        },
      };

      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => adminClient,
      );

      const result = await repo.listExpiredScheduledUsers(now);

      expect(result.map((u) => u.id)).toEqual(['expired']);
    });

    it('warns and skips users with invalid scheduledDeletionAt strings', async () => {
      const now = new Date();
      const adminClient = {
        auth: {
          admin: {
            listUsers: mock(() =>
              Promise.resolve({
                data: {
                  users: [
                    {
                      id: 'bad-date',
                      app_metadata: { scheduledDeletionAt: 'not-a-date' },
                    },
                  ],
                },
                error: null,
              }),
            ),
          },
        },
      };

      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => adminClient,
      );

      const result = await repo.listExpiredScheduledUsers(now);

      expect(result).toEqual([]);
      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it('stops paginating when listUsers returns an error', async () => {
      const now = new Date();
      const adminClient = {
        auth: {
          admin: {
            listUsers: mock(() =>
              Promise.resolve({
                data: null,
                error: new Error('Auth API down'),
              }),
            ),
          },
        },
      };

      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => adminClient,
      );

      const result = await repo.listExpiredScheduledUsers(now);

      expect(result).toEqual([]);
      expect(mockLogger.warn).toHaveBeenCalled();
    });
  });

  describe('deleteUser', () => {
    it('throws when admin.deleteUser returns an error', async () => {
      const adminClient = {
        auth: {
          admin: {
            deleteUser: mock(() =>
              Promise.resolve({ error: new Error('boom') }),
            ),
          },
        },
      };

      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => adminClient,
      );

      await expect(repo.deleteUser('user-1')).rejects.toThrow('boom');
    });

    it('resolves when admin.deleteUser succeeds', async () => {
      const adminClient = {
        auth: {
          admin: {
            deleteUser: mock(() => Promise.resolve({ error: null })),
          },
        },
      };

      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => adminClient,
      );

      await expect(repo.deleteUser('user-1')).resolves.toBeUndefined();
    });
  });

  describe('listLinearIssues', () => {
    const clientAnswering = (...pages: { data: unknown; error: unknown }[]) => {
      let call = 0;
      const query = {
        select: mock(() => query),
        eq: mock(() => query),
        order: mock(() => query),
        range: mock(() => Promise.resolve(pages[call++])),
      };
      const client = { from: mock(() => query) };
      (supabaseService.getServiceRoleClient as ReturnType<typeof mock>) = mock(
        () => client,
      );
      return { client, query };
    };

    it("returns the user's Linear issues, by message id when no number was saved", async () => {
      const { client, query } = clientAnswering({
        data: [
          { id: 'message-1', linear_issue_id: 'PUL-500' },
          { id: 'message-2', linear_issue_id: null },
        ],
        error: null,
      });

      expect(await repo.listLinearIssues('user-1')).toEqual([
        { id: 'PUL-500', isConfirmed: true },
        { id: 'message-2', isConfirmed: false },
      ]);
      expect(client.from).toHaveBeenCalledWith('user_suggestion');
      expect(query.eq).toHaveBeenCalledWith('user_id', 'user-1');
    });

    it('reads past the 1000-row page limit', async () => {
      const fullPage = Array.from({ length: 1000 }, (_, i) => ({
        id: `message-${i}`,
        linear_issue_id: `PUL-${i}`,
      }));
      const { query } = clientAnswering(
        { data: fullPage, error: null },
        {
          data: [{ id: 'message-1000', linear_issue_id: 'PUL-1000' }],
          error: null,
        },
      );

      const issues = await repo.listLinearIssues('user-1');

      expect(issues).toHaveLength(1001);
      expect(issues.at(-1)?.id).toBe('PUL-1000');
      expect(query.range).toHaveBeenCalledWith(1000, 1999);
    });

    it('throws when the read fails', async () => {
      clientAnswering({ data: null, error: new Error('read failed') });

      await expect(repo.listLinearIssues('user-1')).rejects.toThrow(
        'read failed',
      );
    });
  });
});
