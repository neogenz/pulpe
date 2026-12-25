import { describe, it, expect, jest } from 'bun:test';
import { Buffer } from 'node:buffer';
import { SupabaseTagRepository } from './supabase-tag.repository';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { TagRow } from '../../domain/tag.entity';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('client-key'),
};

const mockRow: TagRow = {
  id: 'tag-1',
  user_id: 'user-1',
  name: 'Voyage',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
};

function createMockProvider(
  fromFn: (table: string) => unknown,
): AuthenticatedSupabaseProvider {
  const client = { from: fromFn } as unknown as AuthenticatedSupabaseClient;
  return {
    get client() {
      return client;
    },
    get user() {
      return mockUser;
    },
  } as unknown as AuthenticatedSupabaseProvider;
}

const encryption = {
  getDekFor: jest.fn().mockResolvedValue(Buffer.alloc(32)),
  decryptAmount: jest.fn((ciphertext: string) => Number(ciphertext.slice(4))),
} as unknown as EncryptionPort;

describe('SupabaseTagRepository', () => {
  it('findAll returns mapped camelCase entities ordered by name', async () => {
    const eq = jest.fn().mockReturnValue({
      order: jest.fn().mockResolvedValue({ data: [mockRow], error: null }),
    });
    const provider = createMockProvider(() => ({
      select: () => ({
        eq,
      }),
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    const result = await repo.findAll();

    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(result).toEqual([
      {
        id: 'tag-1',
        userId: 'user-1',
        name: 'Voyage',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
      },
    ]);
  });

  it('findById throws TAG_NOT_FOUND when RLS hides the row', async () => {
    const hiddenError = {
      code: 'PGRST116',
      message: 'JSON object requested, multiple (or no) rows returned',
    };
    const eq = jest.fn();
    const query = {
      eq,
      single: jest.fn().mockResolvedValue({ data: null, error: hiddenError }),
    };
    eq.mockReturnValue(query);
    const provider = createMockProvider(() => ({
      select: () => query,
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    await expect(repo.findById('missing')).rejects.toThrow(BusinessException);
    await expect(repo.findById('missing')).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TAG_NOT_FOUND.code,
      cause: hiddenError,
    });
    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
  });

  it('findById preserves technical Supabase errors as TAG_FETCH_FAILED causes', async () => {
    const dbError = { code: '08006', message: 'connection lost' };
    const eq = jest.fn();
    const query = {
      eq,
      single: jest.fn().mockResolvedValue({ data: null, error: dbError }),
    };
    eq.mockReturnValue(query);
    const provider = createMockProvider(() => ({
      select: () => query,
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    const result = repo.findById('tag-1');

    await expect(result).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TAG_FETCH_FAILED.code,
      cause: dbError,
    });
  });

  it('insert stamps the authenticated user_id', async () => {
    let captured: Record<string, unknown> | undefined;
    const provider = createMockProvider(() => ({
      insert: (row: Record<string, unknown>) => {
        captured = row;
        return {
          select: () => ({
            single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
          }),
        };
      },
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    const result = await repo.insert({ name: 'Voyage' });

    expect(captured?.user_id).toBe('user-1');
    expect(captured?.name).toBe('Voyage');
    expect(result.name).toBe('Voyage');
  });

  it('insert maps unique violation (23505) to TAG_ALREADY_EXISTS conflict', async () => {
    const provider = createMockProvider(() => ({
      insert: () => ({
        select: () => ({
          single: jest.fn().mockResolvedValue({
            data: null,
            error: { code: '23505', message: 'duplicate key value' },
          }),
        }),
      }),
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    await expect(repo.insert({ name: 'Voyage' })).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TAG_ALREADY_EXISTS.code,
    });
  });

  it('update maps unique violation (23505) to TAG_ALREADY_EXISTS conflict', async () => {
    const eq = jest.fn();
    const query = {
      eq,
      select: () => ({
        single: jest.fn().mockResolvedValue({
          data: null,
          error: { code: '23505', message: 'duplicate key value' },
        }),
      }),
    };
    eq.mockReturnValue(query);
    const provider = createMockProvider(() => ({
      update: () => query,
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    await expect(
      repo.update('tag-1', { name: 'Voyage' }),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TAG_ALREADY_EXISTS.code,
    });
  });

  it('update maps PGRST116 to TAG_NOT_FOUND when the row is absent or hidden by RLS', async () => {
    const eq = jest.fn();
    const query = {
      eq,
      select: () => ({
        single: jest.fn().mockResolvedValue({
          data: null,
          error: { code: 'PGRST116', message: 'JSON object requested' },
        }),
      }),
    };
    eq.mockReturnValue(query);
    const provider = createMockProvider(() => ({
      update: () => query,
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    await expect(
      repo.update('missing', { name: 'Voyage' }),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TAG_NOT_FOUND.code,
    });
  });

  it('update maps database errors to TAG_UPDATE_FAILED', async () => {
    const eq = jest.fn();
    const query = {
      eq,
      select: () => ({
        single: jest.fn().mockResolvedValue({
          data: null,
          error: { code: '08006', message: 'connection lost' },
        }),
      }),
    };
    eq.mockReturnValue(query);
    const provider = createMockProvider(() => ({
      update: () => query,
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    await expect(
      repo.update('tag-1', { name: 'Voyage' }),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TAG_UPDATE_FAILED.code,
    });
  });

  it('update renames and returns the mapped entity', async () => {
    let captured: Record<string, unknown> | undefined;
    const eq = jest.fn();
    const query = {
      eq,
      select: () => ({
        single: jest.fn().mockResolvedValue({
          data: { ...mockRow, name: 'Santé' },
          error: null,
        }),
      }),
    };
    eq.mockReturnValue(query);
    const provider = createMockProvider(() => ({
      update: (row: Record<string, unknown>) => {
        captured = row;
        return query;
      },
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    const result = await repo.update('tag-1', { name: 'Santé' });

    expect(captured).toEqual({ name: 'Santé' });
    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(result.name).toBe('Santé');
  });

  it('delete propagates database errors as TAG_DELETE_FAILED', async () => {
    const cleanupError = { message: 'connection lost' };
    const eq = jest.fn();
    const query = { eq };
    eq.mockImplementation(() =>
      eq.mock.calls.length === 2
        ? Promise.resolve({ error: cleanupError })
        : query,
    );
    const provider = createMockProvider(() => ({
      delete: () => query,
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    await expect(repo.delete('tag-1')).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TAG_DELETE_FAILED.code,
    });
  });

  it('delete succeeds idempotently when no visible row exists', async () => {
    const eq = jest.fn();
    const query = { eq };
    eq.mockImplementation(() =>
      eq.mock.calls.length === 2 ? Promise.resolve({ error: null }) : query,
    );
    const provider = createMockProvider(() => ({
      delete: () => query,
    }));
    const repo = new SupabaseTagRepository(provider, encryption);

    await expect(repo.delete('missing')).resolves.toBeUndefined();
    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
  });

  const historyQuery = (
    pages: { expense: object }[][],
    error: unknown = null,
  ) => {
    const query = {
      select: jest.fn(),
      eq: jest.fn(),
      gte: jest.fn(),
      lte: jest.fn(),
      order: jest.fn(),
      range: jest.fn(),
      overrideTypes: jest.fn(async () => ({
        data: error ? null : (pages.shift() ?? []),
        error,
      })),
    };
    for (const step of [
      'select',
      'eq',
      'gte',
      'lte',
      'order',
      'range',
    ] as const)
      query[step].mockReturnValue(query);
    return query;
  };
  const historyRepository = (tables: Record<string, unknown>) =>
    new SupabaseTagRepository(
      createMockProvider(
        (table) =>
          tables[table] ?? {
            select: () => ({
              eq: async () => ({
                data: [
                  {
                    id: 'chantier',
                    name: 'Chantier Dupont',
                    direction: 'own',
                    archived_at: null,
                    separated_from_budget: true,
                  },
                ],
                error: null,
              }),
            }),
          },
      ),
      encryption,
    );
  const expense = (amount: number, month: number, over: object = {}) => ({
    expense: {
      amount: `enc:${amount}`,
      account_id: null,
      monthly_budget: { month, year: month > 6 ? 2026 : 2027 },
      ...over,
    },
  });

  it('findHistoryContributions decrypts the expenses of the requested periods only', async () => {
    (encryption.decryptAmount as jest.Mock).mockClear();
    const planned = historyQuery([
      [
        // CA20: what is prévu or réel on Chantier Dupont is left out.
        expense(4000, 12, { account_id: 'chantier' }),
        expense(100, 12),
        expense(999, 11),
        expense(999, 2),
      ],
    ]);
    const actual = historyQuery([
      [
        expense(75, 1, { budget_line_id: null, budget_line: null }),
        // Attached to a prévision of a separated account: it follows it.
        expense(30, 1, {
          budget_line_id: 'line-chantier',
          budget_line: { account_id: 'chantier' },
        }),
      ],
    ]);

    const result = await historyRepository({
      budget_line_tag: planned,
      transaction_tag: actual,
    }).findHistoryContributions(
      'tag-1',
      { month: 12, year: 2026 },
      { month: 1, year: 2027 },
    );

    expect(result).toEqual({
      planned: [{ month: 12, year: 2026, amount: 100 }],
      actual: [{ month: 1, year: 2027, amount: 75 }],
    });
    expect(encryption.decryptAmount).toHaveBeenCalledTimes(2);
    for (const query of [planned, actual]) {
      expect(query.eq.mock.calls).toEqual([
        ['tag_id', 'tag-1'],
        ['expense.kind', 'expense'],
        ['expense.monthly_budget.user_id', 'user-1'],
      ]);
    }
  });

  it('findHistoryContributions reads past the 1,000 rows of a page', async () => {
    const planned = historyQuery([
      Array.from({ length: 1_000 }, () => expense(1, 12)),
      [expense(1, 12)],
    ]);

    const result = await historyRepository({
      budget_line_tag: planned,
      transaction_tag: historyQuery([[]]),
    }).findHistoryContributions(
      'tag-1',
      { month: 12, year: 2026 },
      { month: 12, year: 2026 },
    );

    expect(result.planned).toHaveLength(1_001);
    expect(planned.order).toHaveBeenCalledWith('budget_line_id');
    expect(planned.range.mock.calls).toEqual([
      [0, 999],
      [1_000, 1_999],
    ]);
  });

  it('findHistoryContributions names the tag when history loading fails', async () => {
    const dbError = { code: '08006', message: 'connection lost' };

    await expect(
      historyRepository({
        budget_line_tag: historyQuery([], dbError),
        transaction_tag: historyQuery([[]]),
      }).findHistoryContributions(
        'tag-1',
        { month: 1, year: 2026 },
        { month: 3, year: 2026 },
      ),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TAG_FETCH_FAILED.code,
      cause: dbError,
      loggingContext: {
        operation: 'getTagHistory',
        entityId: 'tag-1',
      },
    });
  });
});
