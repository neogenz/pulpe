import { describe, expect, it } from 'bun:test';
import { fakeEncryption } from '@/test/fake-encryption';
import { fakeSupabase, pgError, query, row } from '@/test/fake-postgrest';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { SupabaseTagRepository } from './supabase-tag.repository';

function setup(tables: Parameters<typeof fakeSupabase>[0]) {
  const encryption = fakeEncryption();
  const user = createMockAuthenticatedUser({ id: 'user-1' });
  const repo = new SupabaseTagRepository(
    fakeSupabase(tables, user).provider,
    encryption,
  );
  return { repo, encryption };
}

const AT = '2024-01-01T00:00:00Z';
const TAG_ROW = {
  id: 'tag-1',
  user_id: 'user-1',
  name: 'Voyage',
  created_at: AT,
  updated_at: AT,
};
const ONE_TAG_OF_THE_USER = [
  ['id', 'tag-1'],
  ['user_id', 'user-1'],
];

describe('SupabaseTagRepository', () => {
  it.each([
    ['findById', 'getTag', '08006', 'ERR_TAG_FETCH_FAILED'],
    ['insert', 'createTag', '23505', 'ERR_TAG_ALREADY_EXISTS'],
    ['update', 'updateTag', '23505', 'ERR_TAG_ALREADY_EXISTS'],
    ['update', 'updateTag', '08006', 'ERR_TAG_UPDATE_FAILED'],
    ['delete', 'deleteTag', '08006', 'ERR_TAG_DELETE_FAILED'],
  ] as const)(
    '%s logs %s and, when the database answers %s, refuses with %s',
    async (method, operation, sqlState, code) => {
      const { repo } = setup({ tag: [query(pgError(sqlState))] });
      const call = {
        findById: () => repo.findById('tag-1'),
        insert: () => repo.insert({ name: 'Voyage' }),
        update: () => repo.update('tag-1', { name: 'Voyage' }),
        delete: () => repo.delete('tag-1'),
      }[method];

      await expect(call()).rejects.toMatchObject({
        code,
        cause: { code: sqlState },
        loggingContext: { operation },
      });
    },
  );

  it('refuses with 404 the tag that is missing or belongs to another user', async () => {
    const { repo } = setup({ tag: [query(row(null)), query(row(null))] });
    const missing = { status: 404, code: 'ERR_TAG_NOT_FOUND' };

    await expect(repo.findById('tag-1')).rejects.toMatchObject(missing);
    await expect(
      repo.update('tag-1', { name: 'Voyage' }),
    ).rejects.toMatchObject(missing);
  });

  it('findAll answers the tags of the user by name', async () => {
    const read = query(row([TAG_ROW]));
    const { repo } = setup({ tag: [read] });

    expect(await repo.findAll()).toEqual([
      {
        id: 'tag-1',
        userId: 'user-1',
        name: 'Voyage',
        createdAt: AT,
        updatedAt: AT,
      },
    ]);
    expect(read.calls.slice(1)).toEqual([
      ['eq', ['user_id', 'user-1']],
      ['order', ['name', { ascending: true }]],
    ]);
  });

  it('findById reads one tag of the user', async () => {
    const read = query(row(TAG_ROW));
    const { repo } = setup({ tag: [read] });

    expect(await repo.findById('tag-1')).toMatchObject({ name: 'Voyage' });
    expect(read.argsOf('eq')).toEqual(ONE_TAG_OF_THE_USER);
  });

  it('insert writes the tag for the user', async () => {
    const insert = query(row(TAG_ROW));
    const { repo } = setup({ tag: [insert] });

    expect(await repo.insert({ name: 'Voyage' })).toMatchObject({
      id: 'tag-1',
      name: 'Voyage',
    });
    expect(insert.argsOf('insert')).toEqual([
      [{ user_id: 'user-1', name: 'Voyage' }],
    ]);
  });

  it('update renames one tag of the user', async () => {
    const update = query(row({ ...TAG_ROW, name: 'Santé' }));
    const { repo } = setup({ tag: [update] });

    expect(await repo.update('tag-1', { name: 'Santé' })).toMatchObject({
      name: 'Santé',
    });
    expect(update.argsOf('update')).toEqual([[{ name: 'Santé' }]]);
    expect(update.argsOf('eq')).toEqual(ONE_TAG_OF_THE_USER);
  });

  it('delete removes one tag of the user, silent when there is none', async () => {
    const removal = query(row(null));
    const { repo } = setup({ tag: [removal] });

    await repo.delete('tag-1');

    expect(removal.calls[0]).toEqual(['delete', []]);
    expect(removal.argsOf('eq')).toEqual(ONE_TAG_OF_THE_USER);
  });

  describe('findHistoryContributions', () => {
    const DECEMBER = { month: 12, year: 2026 };
    const expense = (amount: number, month: number, more: object = {}) => ({
      expense: {
        amount: `enc:${amount}`,
        account_id: null,
        monthly_budget: { month, year: month > 6 ? 2026 : 2027 },
        ...more,
      },
    });
    const accounts = () =>
      query(row([{ id: 'chantier', separated_from_budget: true }]));

    it('decrypts the expenses of the requested periods only', async () => {
      const planned = query(
        row([
          // CA20: what is prévu or réel on a separated account is left out.
          expense(4000, 12, { account_id: 'chantier' }),
          expense(100, 12),
          expense(999, 11),
          expense(999, 2),
        ]),
      );
      const actual = query(
        row([
          expense(75, 1, { budget_line_id: null, budget_line: null }),
          // Attached to a prévision of a separated account: it follows it.
          expense(30, 1, {
            budget_line_id: 'line-chantier',
            budget_line: { account_id: 'chantier' },
          }),
        ]),
      );
      const { repo, encryption } = setup({
        asset: [accounts()],
        budget_line_tag: [planned],
        transaction_tag: [actual],
      });

      expect(
        await repo.findHistoryContributions('tag-1', DECEMBER, {
          month: 1,
          year: 2027,
        }),
      ).toEqual({
        planned: [{ month: 12, year: 2026, amount: 100 }],
        actual: [{ month: 1, year: 2027, amount: 75 }],
      });
      expect(encryption.decryptAmount).toHaveBeenCalledTimes(2);
      for (const { argsOf } of [planned, actual]) {
        expect(argsOf('eq')).toEqual([
          ['tag_id', 'tag-1'],
          ['expense.kind', 'expense'],
          ['expense.monthly_budget.user_id', 'user-1'],
        ]);
      }
    });

    it('reads past the 1,000 rows of a page', async () => {
      const pages = [
        query(row(Array.from({ length: 1_000 }, () => expense(1, 12)))),
        query(row([expense(1, 12)])),
      ];
      const { repo } = setup({
        asset: [accounts()],
        budget_line_tag: pages,
        transaction_tag: [query()],
      });

      const { planned } = await repo.findHistoryContributions(
        'tag-1',
        DECEMBER,
        DECEMBER,
      );

      expect(planned).toHaveLength(1_001);
      expect(pages.map(({ argsOf }) => argsOf('range'))).toEqual([
        [[0, 999]],
        [[1_000, 1_999]],
      ]);
      expect(pages[0].argsOf('order')).toEqual([['budget_line_id']]);
    });

    it('names the tag when the read fails', async () => {
      const { repo } = setup({
        asset: [accounts()],
        budget_line_tag: [query(pgError('08006'))],
        transaction_tag: [query()],
      });

      await expect(
        repo.findHistoryContributions('tag-1', DECEMBER, DECEMBER),
      ).rejects.toMatchObject({
        code: 'ERR_TAG_FETCH_FAILED',
        cause: { code: '08006' },
        loggingContext: { operation: 'getTagHistory', entityId: 'tag-1' },
      });
    });
  });
});
