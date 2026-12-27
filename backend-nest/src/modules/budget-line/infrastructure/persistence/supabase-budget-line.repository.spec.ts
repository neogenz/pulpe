import { describe, expect, it } from 'bun:test';
import { aBudgetLine, aBudgetLineRow } from '@/test/builders';
import { fakeEncryption } from '@/test/fake-encryption';
import { fakeSupabase, pgError, query, row } from '@/test/fake-postgrest';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
} from '@/test/test-mocks';
import { ClientKeyAlreadyUsedError } from '../../domain/client-key-already-used.error';
import {
  SPREAD_GROUP_EXISTS_RPC_MESSAGE,
  SPREAD_SOURCE_UNAVAILABLE_RPC_MESSAGE,
} from './schemas/rpc-payload.schemas';
import { SupabaseBudgetLineRepository } from './supabase-budget-line.repository';

const user = createMockAuthenticatedUser({ id: 'user-1' });

function setup(tables: Parameters<typeof fakeSupabase>[0]) {
  const encryption = fakeEncryption();
  const logger = createMockPinoLogger();
  const repo = new SupabaseBudgetLineRepository(
    fakeSupabase(tables, user).provider,
    encryption,
    logger,
  );
  return { repo, encryption, logger };
}

const RENT_ROW = aBudgetLineRow({ amount: 'enc:1200' });
const RENT = aBudgetLine({ amount: 1200 });
const CREATE = {
  budgetId: 'budget-1',
  name: 'Rent',
  amount: 1200,
  kind: 'expense',
  recurrence: 'fixed',
  isManuallyAdjusted: false,
} as const;
const SPREAD_GROUP = 'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const SPREAD_LINE = {
  budgetId: '550e8400-e29b-41d4-a716-446655440002',
  name: 'Prime assurance',
  amount: 100,
  kind: 'expense',
  recurrence: 'one_off',
} as const;

const GOAL_REFUSED = 'Savings goal access denied';
const PAST_DEADLINE = 'Savings goal line outside target horizon';

const ACCOUNT_IS_ASSET =
  'new row for relation "budget_line" violates check constraint "budget_line_account_not_asset"';

describe('SupabaseBudgetLineRepository', () => {
  it.each([
    ['findById', '42000', '', 404, 'ERR_BUDGET_LINE_NOT_FOUND'],
    ['findSpreadSource', '42000', '', 404, 'ERR_BUDGET_LINE_NOT_FOUND'],
    ['validateAccess', '08006', '', 404, 'ERR_BUDGET_LINE_NOT_FOUND'],
    ['fetchBudgetIdForLine', '42000', '', 500, 'ERR_BUDGET_LINE_FETCH_FAILED'],
    ['insert', '23505', '', 409, 'ERR_BUDGET_LINE_ALREADY_EXISTS'],
    [
      'insert',
      'P0001',
      PAST_DEADLINE,
      422,
      'ERR_SAVINGS_GOAL_LINE_OUTSIDE_HORIZON',
    ],
    ['delete', '08006', '', 500, 'ERR_BUDGET_LINE_DELETE_FAILED'],
    ['update', '23505', '', 409, 'ERR_BUDGET_LINE_ALREADY_EXISTS'],
    ['update', '42000', '', 500, 'ERR_BUDGET_LINE_UPDATE_FAILED'],
    // CA25: the account of a line cannot be the asset it feeds.
    ['update', '23514', ACCOUNT_IS_ASSET, 400, 'ERR_BUSINESS_RULE_VIOLATION'],
    [
      'update',
      'P0001',
      PAST_DEADLINE,
      422,
      'ERR_SAVINGS_GOAL_LINE_OUTSIDE_HORIZON',
    ],
    // The webapp always sends the tags, so its edits take this RPC.
    ['updateWithTags', '23503', '', 404, 'ERR_TAG_NOT_FOUND'],
    // The goal was deleted in another tab while this edit still carries its id.
    [
      'updateWithTags',
      'P0001',
      GOAL_REFUSED,
      404,
      'ERR_SAVINGS_GOAL_NOT_FOUND',
    ],
    [
      'updateWithTags',
      'P0001',
      PAST_DEADLINE,
      422,
      'ERR_SAVINGS_GOAL_LINE_OUTSIDE_HORIZON',
    ],
    ['createSpread', '42000', '', 500, 'ERR_BUDGET_LINE_CREATE_FAILED'],
    ['createSpread', 'P0001', GOAL_REFUSED, 404, 'ERR_SAVINGS_GOAL_NOT_FOUND'],
    [
      'createSpread',
      'P0001',
      PAST_DEADLINE,
      422,
      'ERR_SAVINGS_GOAL_LINE_OUTSIDE_HORIZON',
    ],
    // The source is already consumed: a double tap, or a retry.
    [
      'createSpread',
      'P0001',
      SPREAD_SOURCE_UNAVAILABLE_RPC_MESSAGE,
      409,
      'ERR_BUDGET_LINE_ALREADY_SPREAD',
    ],
    ['toggleCheckRpc', '42000', '', 500, 'ERR_BUDGET_LINE_UPDATE_FAILED'],
  ] as const)(
    '%s, when the database answers %s %s, refuses with %i %s',
    async (method, sqlState, message, status, code) => {
      const refused = [query(pgError(sqlState, message))];
      const { repo } = setup({
        budget_line: refused,
        'rpc:update_budget_line_with_tags': refused,
        'rpc:create_budget_lines_spread': refused,
        'rpc:toggle_budget_line_check': refused,
      });
      const calls: Record<typeof method, [string, () => Promise<unknown>]> = {
        findById: ['getBudgetLine', () => repo.findById('line-1')],
        findSpreadSource: [
          'findSpreadSource',
          () => repo.findSpreadSource('line-1'),
        ],
        validateAccess: [
          'validateAccess',
          () => repo.validateAccess('line-1', 'user-1'),
        ],
        fetchBudgetIdForLine: [
          'fetchBudgetIdForLine',
          () => repo.fetchBudgetIdForLine('line-1'),
        ],
        insert: ['createBudgetLine', () => repo.insert(CREATE)],
        delete: ['deleteBudgetLine', () => repo.delete('line-1')],
        update: [
          'updateBudgetLine',
          () => repo.update('line-1', { name: 'X' }),
        ],
        updateWithTags: [
          'updateBudgetLine',
          () => repo.update('line-1', { tagIds: ['tag-1'] }),
        ],
        createSpread: [
          'createSpreadBudgetLines',
          () => repo.createSpread(SPREAD_GROUP, [SPREAD_LINE]),
        ],
        toggleCheckRpc: ['toggleCheck', () => repo.toggleCheckRpc('line-1')],
      };
      const [operation, call] = calls[method];

      await expect(call()).rejects.toMatchObject({
        status,
        code,
        cause: { code: sqlState },
        loggingContext: { operation },
      });
    },
  );

  it('findById returns the decrypted line', async () => {
    const read = query(row(RENT_ROW));
    const { repo } = setup({ budget_line: [read] });

    expect(await repo.findById('line-1')).toEqual(RENT);
    expect(read.argsOf('eq')).toEqual([['id', 'line-1']]);
  });

  describe('validateAccess', () => {
    const accessTo = (owner: string) =>
      query(
        row({
          ...RENT_ROW,
          source_savings_goal_id: 'goal-1',
          monthly_budget: { user_id: owner },
        }),
      );

    it('returns what a write must know of a line of the user', async () => {
      const read = accessTo('user-1');
      const { repo } = setup({ budget_line: [read] });

      expect(await repo.validateAccess('line-1', 'user-1')).toEqual({
        sourceSavingsGoalId: 'goal-1',
        checkedAt: null,
      });
      expect(read.argsOf('eq')).toEqual([['id', 'line-1']]);
    });

    it('answers 404 for the line of someone else', async () => {
      const { repo } = setup({ budget_line: [accessTo('user-2')] });

      await expect(
        repo.validateAccess('line-1', 'user-1'),
      ).rejects.toMatchObject({
        code: 'ERR_BUDGET_LINE_NOT_FOUND',
        loggingContext: {
          operation: 'validateAccess',
          entityId: 'line-1',
          reason: 'user_mismatch',
        },
      });
    });
  });

  describe('insert', () => {
    it('writes the amount encrypted and returns the decrypted line', async () => {
      const insert = query(row(RENT_ROW));
      const { repo, encryption } = setup({ budget_line: [insert] });

      expect(await repo.insert(CREATE)).toEqual(RENT);
      expect(insert.argsOf('insert')).toMatchObject([
        [{ budget_id: 'budget-1', name: 'Rent', amount: 'enc:1200' }],
      ]);
      expect(encryption.ensureUserDEK).toHaveBeenCalledWith(
        'user-1',
        user.clientKey,
      );
    });

    it('links the tags and returns them', async () => {
      const link = query(row(null));
      const { repo } = setup({
        budget_line: [query(row(RENT_ROW))],
        budget_line_tag: [link],
      });

      expect(await repo.insert({ ...CREATE, tagIds: ['tag-1'] })).toEqual({
        ...RENT,
        tagIds: ['tag-1'],
      });
      expect(link.calls).toEqual([
        ['insert', [[{ budget_line_id: 'line-1', tag_id: 'tag-1' }]]],
      ]);
    });

    it('deletes the line when a tag cannot be linked, and warns when that fails too', async () => {
      const cleanup = query(pgError('08006'));
      const { repo, logger } = setup({
        budget_line: [query(row(RENT_ROW)), cleanup],
        budget_line_tag: [query(pgError('23503'))],
      });

      await expect(
        repo.insert({ ...CREATE, tagIds: ['missing-tag'] }),
      ).rejects.toMatchObject({ code: 'ERR_TAG_NOT_FOUND' });
      expect(cleanup.calls).toEqual([
        ['delete', []],
        ['eq', ['id', 'line-1']],
      ]);
      expect(logger.warn).toHaveBeenCalledWith(
        {
          operation: 'createBudgetLine.compensateTagFailure',
          entityId: 'line-1',
          err: { code: '08006', message: '08006' },
        },
        'Failed to delete budget line after tag linking failure',
      );
    });
  });

  it('delete removes the line it is given', async () => {
    const removal = query(row(null));
    const { repo } = setup({ budget_line: [removal] });

    await repo.delete('line-1');

    expect(removal.calls).toEqual([
      ['delete', []],
      ['eq', ['id', 'line-1']],
    ]);
  });

  describe('fetchBudgetIdForLine', () => {
    it('returns the budget of the line', async () => {
      const read = query(row({ budget_id: 'budget-1' }));
      const { repo } = setup({ budget_line: [read] });

      expect(await repo.fetchBudgetIdForLine('line-1')).toBe('budget-1');
      expect(read.argsOf('eq')).toEqual([['id', 'line-1']]);
    });

    it('returns null for a missing line', async () => {
      const { repo } = setup({ budget_line: [query(row(null))] });

      expect(await repo.fetchBudgetIdForLine('missing')).toBeNull();
    });
  });

  describe('update', () => {
    it.each([
      ['a patch', { name: 'X' }],
      ['an empty patch', {}],
    ])(
      'answers 404 to %s for a line missing or hidden by RLS',
      async (_, patch) => {
        const { repo } = setup({ budget_line: [query(row(null))] });

        await expect(repo.update('missing', patch)).rejects.toMatchObject({
          status: 404,
          code: 'ERR_BUDGET_LINE_NOT_FOUND',
        });
      },
    );

    it('writes the given fields and returns the decrypted line', async () => {
      const update = query(row(RENT_ROW));
      const { repo } = setup({ budget_line: [update] });

      expect(await repo.update('line-1', { name: 'Updated' })).toEqual(RENT);
      expect(update.argsOf('update')).toEqual([
        [{ name: 'Updated', updated_at: expect.any(String) }],
      ]);
      expect(update.argsOf('eq')).toEqual([['id', 'line-1']]);
    });

    it.each([
      [
        'the fields and the tags',
        { name: 'Updated', amount: 900 },
        { name: 'Updated', amount: 'enc:900' },
      ],
      ['the tags alone', {}, {}],
      ['a cleared account (CA26)', { accountId: null }, { account_id: null }],
    ])('sends %s in one RPC', async (_, patch, written) => {
      const update = query(row(RENT_ROW));
      const { repo } = setup({ 'rpc:update_budget_line_with_tags': [update] });

      const updated = await repo.update('line-1', {
        ...patch,
        tagIds: ['tag-1'],
      });

      expect(update.argsOf('rpc')).toEqual([
        [
          {
            p_budget_line_id: 'line-1',
            p_patch: { ...written, updated_at: expect.any(String) },
            p_tag_ids: ['tag-1'],
          },
        ],
      ]);
      expect(updated.tagIds).toEqual(['tag-1']);
    });
  });

  it('findSpreadSource returns the goal of the line of the user and its month', async () => {
    const read = query(
      row({
        ...RENT_ROW,
        savings_goal_id: 'goal-1',
        monthly_budget: { month: 1, year: 2026 },
      }),
    );
    const { repo } = setup({ budget_line: [read] });

    expect(await repo.findSpreadSource('line-1')).toMatchObject({
      savingsGoalId: 'goal-1',
      amount: 1200,
      month: 1,
      year: 2026,
    });
    expect(read.argsOf('eq')).toEqual([
      ['id', 'line-1'],
      ['monthly_budget.user_id', 'user-1'],
    ]);
  });

  describe('createSpread', () => {
    it.each([
      ['no source', undefined, {}],
      [
        'a forecast as source',
        { type: 'budget_line', id: 'source-1' },
        { p_source_budget_line_id: 'source-1' },
      ],
      [
        'a transaction as source',
        { type: 'transaction', id: 'source-1' },
        { p_source_transaction_id: 'source-1' },
      ],
    ] as const)(
      'creates the lines in one RPC, with %s',
      async (_, source, sent) => {
        const create = query(row([RENT_ROW]));
        const { repo } = setup({ 'rpc:create_budget_lines_spread': [create] });

        expect(
          await repo.createSpread(SPREAD_GROUP, [SPREAD_LINE], source),
        ).toEqual([RENT]);
        expect(create.argsOf('rpc')).toEqual([
          [
            {
              p_spread_group_id: SPREAD_GROUP,
              p_lines: [expect.objectContaining({ amount: 'enc:100' })],
              ...sent,
            },
          ],
        ]);
      },
    );

    it('tells a replayed group apart, so that the use case answers its lines', async () => {
      const { repo } = setup({
        'rpc:create_budget_lines_spread': [
          query(pgError('P0001', SPREAD_GROUP_EXISTS_RPC_MESSAGE)),
        ],
      });

      const refused = repo.createSpread(SPREAD_GROUP, [SPREAD_LINE]);

      await expect(refused).rejects.toBeInstanceOf(ClientKeyAlreadyUsedError);
      await expect(refused).rejects.toMatchObject({ groupId: SPREAD_GROUP });
    });
  });

  it('toggleCheckRpc checks the line and reads its tags in one RPC', async () => {
    const toggle = query(
      row({ ...RENT_ROW, budget_line_tag: [{ tag_id: 'tag-1' }] }),
    );
    const { repo } = setup({ 'rpc:toggle_budget_line_check': [toggle] });

    expect(await repo.toggleCheckRpc('line-1')).toEqual({
      ...RENT,
      tagIds: ['tag-1'],
    });
    expect(toggle.argsOf('rpc')).toEqual([[{ p_budget_line_id: 'line-1' }]]);
    expect(toggle.argsOf('select')).toEqual([['*, budget_line_tag(tag_id)']]);
  });

  describe('findBySpreadGroupId', () => {
    it('gives each occurrence its consumed amount and its number of movements', async () => {
      const occurrence = (id: string, month: number, amounts: unknown[]) => ({
        ...RENT_ROW,
        id,
        monthly_budget: { month, year: 2026 },
        transaction: amounts.map((amount) => ({ amount })),
      });
      const read = query(
        row([
          occurrence('line-1', 5, ['enc:30', 'enc:50']),
          occurrence('line-2', 6, []),
          occurrence('line-3', 7, ['enc:20', null, 'unreadable']),
        ]),
      );
      const { repo } = setup({ budget_line: [read] });

      expect(await repo.findBySpreadGroupId('group-1')).toMatchObject([
        { budgetLineId: 'line-1', month: 5, consumed: 80, transactionCount: 2 },
        { budgetLineId: 'line-2', month: 6, consumed: 0, transactionCount: 0 },
        { budgetLineId: 'line-3', month: 7, consumed: 20, transactionCount: 3 },
      ]);
      expect(read.argsOf('eq')).toEqual([['spread_group_id', 'group-1']]);
    });

    it('answers an empty group without reading the key', async () => {
      const { repo, encryption } = setup({ budget_line: [query()] });

      expect(await repo.findBySpreadGroupId('empty')).toEqual([]);
      expect(encryption.getDekFor).not.toHaveBeenCalled();
    });
  });
});
