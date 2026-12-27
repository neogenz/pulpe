import { describe, expect, it } from 'bun:test';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import { aTransactionRow } from '@/test/builders';
import { writeKeyEncryption } from '@/test/fake-encryption';
import { fakeSupabase, pgError, query, row } from '@/test/fake-postgrest';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
} from '@/test/test-mocks';
import { SupabaseTransactionRepository } from './supabase-transaction.repository';

function setup(
  tables: Parameters<typeof fakeSupabase>[0],
  encryption: Partial<EncryptionPort> = {},
) {
  const logger = createMockPinoLogger();
  const repo = new SupabaseTransactionRepository(
    fakeSupabase(tables, createMockAuthenticatedUser({ id: 'user-1' }))
      .provider,
    writeKeyEncryption(encryption),
    logger,
  );
  return { repo, logger };
}

const RESTAURANT = aTransactionRow({
  id: 'txn-1',
  name: 'Restaurant',
  amount: 'enc:50',
});
const CREATE = {
  budgetId: 'budget-1',
  name: 'Restaurant',
  amount: 50,
  kind: 'expense',
  transactionDate: '2024-01-15T12:00:00Z',
} as const;

describe('SupabaseTransactionRepository', () => {
  it.each([
    ['findById', '42000', 404, 'ERR_TRANSACTION_NOT_FOUND'],
    ['findSpreadSource', '42000', 404, 'ERR_TRANSACTION_NOT_FOUND'],
    ['insert', '23505', 409, 'ERR_TRANSACTION_ALREADY_EXISTS'],
    ['insert', '42000', 500, 'ERR_TRANSACTION_CREATE_FAILED'],
    ['hasAnyTransaction', '42000', 500, 'ERR_TRANSACTION_FETCH_FAILED'],
    ['delete', '42000', 404, 'ERR_TRANSACTION_NOT_FOUND'],
    // A transaction linked to a savings goal locks its own row, then the
    // goal's, the reverse of the goal RPCs. The victim of that deadlock wrote
    // nothing: "not found" would tell the client its row vanished.
    ['delete', '40P01', 409, 'ERR_CONCURRENT_MODIFICATION'],
    ['deleteWithdrawal', '42000', 500, 'ERR_TRANSACTION_DELETE_FAILED'],
    ['deleteWithdrawal', '40P01', 409, 'ERR_CONCURRENT_MODIFICATION'],
    ['toggleCheck', '42000', 500, 'ERR_TRANSACTION_UPDATE_FAILED'],
    ['findMutationContext', '42000', 500, 'ERR_TRANSACTION_FETCH_FAILED'],
    // Only a missing row is "not found": a failed read must not refuse as 404.
    ['readForecast', '57014', 500, 'ERR_BUDGET_LINE_FETCH_FAILED'],
  ] as const)(
    '%s, when the database answers %s, refuses with %i %s',
    async (method, sqlState, status, code) => {
      const refused = [query(pgError(sqlState))];
      const { repo } = setup({
        transaction: refused,
        budget_line: refused,
        'rpc:toggle_transaction_check': refused,
      });
      const call = {
        findById: () => repo.findById('txn-1'),
        findSpreadSource: () => repo.findSpreadSource('txn-1'),
        insert: () => repo.insert(CREATE),
        hasAnyTransaction: () => repo.hasAnyTransaction(),
        delete: () => repo.delete('txn-1'),
        deleteWithdrawal: () =>
          repo.delete('txn-1', ERROR_DEFINITIONS.TRANSACTION_DELETE_FAILED),
        toggleCheck: () => repo.toggleCheck('txn-1'),
        findMutationContext: () => repo.findMutationContext('txn-1'),
        readForecast: () => repo.fetchBudgetLineForAllocation('line-1'),
      }[method];

      await expect(call()).rejects.toMatchObject({ status, code });
    },
  );

  describe('hasAnyTransaction', () => {
    it.each([
      [{ id: 'txn-1' }, true],
      [null, false],
    ])('answers %j as %p', async (data, expected) => {
      const read = query(row(data));
      const { repo } = setup({ transaction: [read] });

      expect(await repo.hasAnyTransaction()).toBe(expected);
      expect(read.argsOf('limit')).toEqual([[1]]);
    });
  });

  it('findById returns the decrypted transaction', async () => {
    const read = query(row(RESTAURANT));
    const { repo } = setup({ transaction: [read] });

    expect(await repo.findById('txn-1')).toMatchObject({
      id: 'txn-1',
      budgetId: 'budget-1',
      amount: 50,
    });
    expect(read.argsOf('eq')).toEqual([['id', 'txn-1']]);
  });

  describe('insert', () => {
    it('writes the amount encrypted and returns the decrypted row', async () => {
      const insert = query(row(RESTAURANT));
      const { repo } = setup({ transaction: [insert] });

      expect(await repo.insert(CREATE)).toMatchObject({
        id: 'txn-1',
        amount: 50,
      });
      expect(insert.argsOf('insert')).toEqual([
        [
          {
            budget_id: 'budget-1',
            budget_line_id: null,
            account_id: null,
            asset_id: null,
            name: 'Restaurant',
            kind: 'expense',
            transaction_date: '2024-01-15T12:00:00Z',
            checked_at: null,
            amount: 'enc:50',
            original_amount: null,
            original_currency: null,
            target_currency: null,
            exchange_rate: null,
          },
        ],
      ]);
    });

    it('links the tags and returns them', async () => {
      const link = query(row(null));
      const { repo } = setup({
        transaction: [query(row(RESTAURANT))],
        transaction_tag: [link],
      });

      const created = await repo.insert({
        ...CREATE,
        tagIds: ['tag-1', 'tag-2'],
      });

      expect(link.calls).toEqual([
        [
          'insert',
          [
            [
              { transaction_id: 'txn-1', tag_id: 'tag-1' },
              { transaction_id: 'txn-1', tag_id: 'tag-2' },
            ],
          ],
        ],
      ]);
      expect(created.tagIds).toEqual(['tag-1', 'tag-2']);
    });

    it('deletes the transaction when a tag cannot be linked', async () => {
      const cleanup = query(row(null));
      const { repo, logger } = setup({
        transaction: [query(row(RESTAURANT)), cleanup],
        transaction_tag: [query(pgError('23503'))],
      });

      await expect(
        repo.insert({ ...CREATE, tagIds: ['foreign-tag'] }),
      ).rejects.toMatchObject({ code: 'ERR_TAG_NOT_FOUND' });
      expect(cleanup.calls).toEqual([
        ['delete', []],
        ['eq', ['id', 'txn-1']],
      ]);
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('warns when that deletion fails too, and still answers the tag error', async () => {
      const { repo, logger } = setup({
        transaction: [query(row(RESTAURANT)), query(pgError('08006'))],
        transaction_tag: [query(pgError('23503'))],
      });

      await expect(
        repo.insert({ ...CREATE, tagIds: ['missing-tag'] }),
      ).rejects.toMatchObject({ code: 'ERR_TAG_NOT_FOUND' });
      expect(logger.warn).toHaveBeenCalledWith(
        {
          operation: 'createTransaction.compensateTagFailure',
          entityId: 'txn-1',
          err: { code: '08006', message: '08006' },
        },
        'Failed to delete transaction after tag linking failure',
      );
    });
  });

  describe('update', () => {
    it.each([
      [
        'the fields and the tags',
        { name: 'Updated', amount: 75, tagIds: ['tag-1'] },
        { name: 'Updated', amount: 'enc:75' },
      ],
      ['the tags alone', { tagIds: ['tag-1'] }, {}],
    ])('sends %s in one RPC', async (_, patch, written) => {
      const update = query(row(RESTAURANT));
      const { repo } = setup({ 'rpc:update_transaction_with_tags': [update] });

      const updated = await repo.update('txn-1', patch);

      expect(update.argsOf('rpc')).toEqual([
        [
          {
            p_transaction_id: 'txn-1',
            p_patch: { ...written, updated_at: expect.any(String) },
            p_tag_ids: ['tag-1'],
          },
        ],
      ]);
      expect(updated.tagIds).toEqual(['tag-1']);
    });

    it('writes nothing else when that RPC refuses a tag', async () => {
      const { repo } = setup({
        'rpc:update_transaction_with_tags': [query(pgError('23503'))],
      });

      await expect(
        repo.update('txn-1', { name: 'Updated', tagIds: ['missing-tag'] }),
      ).rejects.toMatchObject({ code: 'ERR_TAG_NOT_FOUND' });
    });
  });

  it('delete removes the transaction it is given', async () => {
    const removal = query(row(null));
    const { repo } = setup({ transaction: [removal] });

    await repo.delete('txn-1');

    expect(removal.calls).toEqual([
      ['delete', []],
      ['eq', ['id', 'txn-1']],
    ]);
  });

  describe('toggleCheck', () => {
    it('checks the transaction and reads its tags in one RPC', async () => {
      const toggle = query(
        row({ ...RESTAURANT, transaction_tag: [{ tag_id: 'tag-1' }] }),
      );
      const { repo } = setup({ 'rpc:toggle_transaction_check': [toggle] });

      expect(await repo.toggleCheck('txn-1')).toMatchObject({
        id: 'txn-1',
        amount: 50,
        tagIds: ['tag-1'],
      });
      expect(toggle.argsOf('rpc')).toEqual([[{ p_transaction_id: 'txn-1' }]]);
      expect(toggle.argsOf('select')).toEqual([['*, transaction_tag(tag_id)']]);
    });

    it('answers 404 when the RPC says the transaction is missing or not ours', async () => {
      const { repo } = setup({
        'rpc:toggle_transaction_check': [
          query(pgError('P0001', 'Transaction not found or access denied')),
        ],
      });

      await expect(repo.toggleCheck('txn-1')).rejects.toMatchObject({
        status: 404,
        code: 'ERR_TRANSACTION_NOT_FOUND',
      });
    });
  });

  describe('findMutationContext', () => {
    it('returns what a write must know first', async () => {
      const read = query(
        row({ ...RESTAURANT, account_id: 'current', asset_id: 'pilier-3a' }),
      );
      const { repo } = setup({ transaction: [read] });

      expect(await repo.findMutationContext('txn-1')).toEqual({
        budgetId: 'budget-1',
        budgetLineId: null,
        accountId: 'current',
        assetId: 'pilier-3a',
        kind: 'expense',
        amount: 50,
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });
      expect(read.argsOf('eq')).toEqual([['id', 'txn-1']]);
    });

    it('returns null for a missing transaction', async () => {
      const { repo } = setup({ transaction: [query(row(null))] });

      expect(await repo.findMutationContext('missing')).toBeNull();
    });

    it('names the transaction when the amount of a withdrawal is unreadable', async () => {
      // The crypto layer knows nothing about the row: unwrapped, the incident
      // reaches the client as a bare 500 and the logs hold only its stack.
      const cause = new Error('Decrypted amount is not a valid number');
      const { repo } = setup(
        {
          transaction: [
            query(row({ ...RESTAURANT, source_savings_goal_id: 'goal-1' })),
          ],
        },
        {
          decryptAmount: () => {
            throw cause;
          },
        },
      );

      const refused = await repo
        .findMutationContext('txn-1')
        .catch((error) => error);

      expect(refused).toMatchObject({
        code: 'ERR_TRANSACTION_FETCH_FAILED',
        loggingContext: { entityId: 'txn-1' },
      });
      expect(refused.cause).toBe(cause);
    });
  });

  it('fetchBudgetLineForAllocation returns null for a missing forecast', async () => {
    const read = query(row(null));
    const { repo } = setup({ budget_line: [read] });

    expect(await repo.fetchBudgetLineForAllocation('missing')).toBeNull();
    expect(read.argsOf('eq')).toEqual([['id', 'missing']]);
  });

  it('findSpreadSource returns the movement of the user and its month', async () => {
    const read = query(
      row({ ...RESTAURANT, monthly_budget: { month: 1, year: 2026 } }),
    );
    const { repo } = setup({ transaction: [read] });

    expect(await repo.findSpreadSource('txn-1')).toMatchObject({
      amount: 50,
      month: 1,
      year: 2026,
    });
    expect(read.argsOf('eq')).toEqual([
      ['id', 'txn-1'],
      ['monthly_budget.user_id', 'user-1'],
    ]);
  });

  describe('search', () => {
    const PATTERN = '***=courses';
    const CRITERIA = {
      userId: 'user-1',
      searchPattern: PATTERN,
      tagIds: [],
    };
    const found = (id: string, day = 10, more: object = {}) => ({
      id,
      name: `Found ${id}`,
      amount: 'enc:50',
      kind: 'expense',
      transaction_date: `2026-07-${String(day).padStart(2, '0')}`,
      budget_id: 'budget-1',
      account_id: null,
      budget: { description: 'Juillet', month: 7, year: 2026 },
      ...more,
    });
    /** Transactions found by their name, tags found by theirs, transactions of those tags. */
    const searching = (byName: object[], tags: object[], byTag: object[]) => {
      const queries = {
        byName: query(row(byName)),
        tag: query(row(tags)),
        byTag: query(row(byTag)),
      };
      const { repo } = setup({
        transaction: [queries.byName, queries.byTag],
        tag: [queries.tag],
      });
      return { repo, ...queries };
    };
    const GROCERIES = [{ id: 'tag-groceries' }];
    const idsOf = (rows: { id: string }[]) => rows.map(({ id }) => id);

    it('reads nothing without a text nor a tag', async () => {
      const { repo } = setup({});
      const criteria = { ...CRITERIA, searchPattern: null };

      expect(await repo.searchTransactions(criteria)).toEqual([]);
      expect(await repo.searchBudgetLines(criteria)).toEqual([]);
    });

    it('keeps the 25 newest of both text matches, on the account of their forecast', async () => {
      const { repo, byName, tag } = searching(
        Array.from({ length: 25 }, (_, i) =>
          found(`name-${i}`, i + 1, { account_id: 'own-account', line: null }),
        ),
        GROCERIES,
        [
          found('tag', 26, {
            account_id: 'own-account',
            line: { account_id: 'forecast-account' },
          }),
        ],
      );

      const result = await repo.searchTransactions(CRITERIA);

      expect(byName.argsOf('order')).toEqual([
        ['transaction_date', { ascending: false }],
      ]);
      expect(byName.argsOf('limit')).toEqual([[25]]);
      expect(tag.argsOf('eq')).toEqual([['user_id', 'user-1']]);
      expect(tag.argsOf('filter')).toEqual([['name', 'imatch', PATTERN]]);
      expect(result).toHaveLength(25);
      expect(result.slice(0, 2)).toMatchObject([
        { id: 'tag', amount: 50, accountId: 'forecast-account' },
        { id: 'name-24', accountId: 'own-account' },
      ]);
      expect(idsOf(result)).not.toContain('name-0');
    });

    it('finds by tag name a transaction whose own name does not match', async () => {
      const { repo, byTag } = searching([], GROCERIES, [found('txn-tagged')]);

      const result = await repo.searchTransactions(CRITERIA);

      expect(result).toMatchObject([{ id: 'txn-tagged', tagIds: [] }]);
      expect(byTag.argsOf('in')).toEqual([
        ['text_tags.tag_id', ['tag-groceries']],
      ]);
    });

    it('lists once a transaction matched twice, newest first, in the selected years', async () => {
      const { repo, byName, byTag } = searching(
        [found('txn-shared', 10), found('txn-name', 1)],
        GROCERIES,
        [found('txn-tag', 15), found('txn-shared', 10)],
      );

      const result = await repo.searchTransactions({
        ...CRITERIA,
        years: [2025, 2026],
      });

      expect(idsOf(result)).toEqual(['txn-tag', 'txn-shared', 'txn-name']);
      const years = ['budget.year', [2025, 2026]];
      expect(byName.argsOf('in')).toEqual([years]);
      expect(byTag.argsOf('in')).toContainEqual(years);
      const owner = ['budget.user_id', 'user-1'];
      expect(byName.argsOf('eq')).toEqual([owner]);
      expect(byTag.argsOf('eq')).toEqual([owner]);
    });

    it('combines the text and the selected tags, and still answers every tag', async () => {
      const { repo, byName } = searching(
        [
          found('txn-shared', 10, {
            all_tags: [{ tag_id: 'tag-food' }, { tag_id: 'tag-home' }],
          }),
        ],
        [],
        [],
      );

      const result = await repo.searchTransactions({
        ...CRITERIA,
        tagIds: ['tag-food'],
      });

      expect(result).toMatchObject([
        { id: 'txn-shared', tagIds: ['tag-food', 'tag-home'] },
      ]);
      expect(byName.argsOf('select')[0]?.[0]).toContain(
        'all_tags:transaction_tag(tag_id)',
      );
      expect(byName.argsOf('in')).toEqual([
        ['selected_tags.tag_id', ['tag-food']],
      ]);
      expect(byName.argsOf('filter')).toEqual([['name', 'imatch', PATTERN]]);
    });

    it('keeps the tag-name matches when a tag is selected', async () => {
      const { repo, byTag } = searching([], GROCERIES, [found('txn-shared')]);

      const result = await repo.searchTransactions({
        ...CRITERIA,
        tagIds: ['tag-home'],
      });

      expect(idsOf(result)).toEqual(['txn-shared']);
      expect(byTag.argsOf('in')).toEqual([
        ['selected_tags.tag_id', ['tag-home']],
        ['text_tags.tag_id', ['tag-groceries']],
      ]);
    });

    it('searches the forecasts by text, year and selected tags in one query', async () => {
      const lines = query(
        row([
          found('line-selected', 10, {
            recurrence: 'fixed',
            all_tags: [{ tag_id: 'tag-food' }, { tag_id: 'tag-home' }],
          }),
          found('line-plain'),
        ]),
      );
      const { repo } = setup({ budget_line: [lines] });

      const result = await repo.searchBudgetLines({
        ...CRITERIA,
        years: [2026],
        tagIds: ['tag-food', 'tag-home'],
      });

      expect(result).toMatchObject([
        {
          id: 'line-selected',
          recurrence: 'fixed',
          tagIds: ['tag-food', 'tag-home'],
        },
        { id: 'line-plain', tagIds: [] },
      ]);
      expect(lines.argsOf('select')[0]?.[0]).toContain(
        'all_tags:budget_line_tag(tag_id)',
      );
      expect(lines.argsOf('in')).toEqual([
        ['selected_tags.tag_id', ['tag-food', 'tag-home']],
        ['budget.year', [2026]],
      ]);
      expect(lines.argsOf('eq')).toEqual([['budget.user_id', 'user-1']]);
      expect(lines.argsOf('filter')).toEqual([['name', 'imatch', PATTERN]]);
    });

    it('lists the forecasts of the selected tags without a text', async () => {
      const lines = query(row([found('line-tagged')]));
      const { repo } = setup({ budget_line: [lines] });

      const result = await repo.searchBudgetLines({
        ...CRITERIA,
        searchPattern: null,
        tagIds: ['tag-food'],
      });

      expect(idsOf(result)).toEqual(['line-tagged']);
      expect(lines.argsOf('filter')).toEqual([]);
    });
  });

  describe('savings goal withdrawal (PUL-329)', () => {
    const BUDGET_ID = '11111111-1111-4111-8111-111111111111';
    const LINE_ID = '22222222-2222-4222-8222-222222222222';
    const GOAL_ID = '33333333-3333-4333-8333-333333333333';

    // Allocating a realized withdrawal to its forecast: without it, the goal's
    // projection counts the money leaving twice, and nothing shows at the write.
    it.each([
      ['allocated to the forecast it realizes', LINE_ID],
      ['left free', null],
    ])('is created %s', async (_, budgetLineId) => {
      const create = query(
        row({ ...RESTAURANT, budget_line_id: budgetLineId }),
      );
      const { repo } = setup({
        'rpc:create_savings_goal_withdrawal': [create],
      });

      const created = await repo.insertWithdrawal(
        {
          budgetId: BUDGET_ID,
          budgetLineId,
          name: 'Acompte notaire',
          amount: 400,
          kind: 'income',
          transactionDate: '2026-08-05T12:00:00+00:00',
          sourceSavingsGoalId: GOAL_ID,
        },
        7,
      );

      expect(create.argsOf('rpc')).toEqual([
        [
          {
            p_goal_id: GOAL_ID,
            p_expected_revision: 7,
            p_transaction: expect.objectContaining({
              budget_line_id: budgetLineId,
              amount: 'enc:400',
            }),
          },
        ],
      ]);
      expect(created.budgetLineId).toBe(budgetLineId);
    });

    it('is updated without the kind the edit form always sends, which its RPC refuses', async () => {
      const update = query(
        row({ ...RESTAURANT, transaction_tag: [{ tag_id: 'tag-1' }] }),
      );
      const { repo } = setup({
        'rpc:update_savings_goal_withdrawal': [update],
      });

      const updated = await repo.updateWithdrawal(
        'txn-1',
        { name: 'Retrait Maison', amount: 450, kind: 'income' },
        7,
      );

      expect(updated).toMatchObject({ id: 'txn-1', tagIds: ['tag-1'] });
      expect(update.argsOf('rpc')).toEqual([
        [
          {
            p_transaction_id: 'txn-1',
            p_expected_revision: 7,
            p_patch: { name: 'Retrait Maison', amount: 'enc:450' },
          },
        ],
      ]);
    });

    it('answers the tags it was given, not the ones it had', async () => {
      const { repo } = setup({
        'rpc:update_savings_goal_withdrawal': [
          query(row({ ...RESTAURANT, transaction_tag: [{ tag_id: 'tag-1' }] })),
        ],
      });

      const updated = await repo.updateWithdrawal('txn-1', { tagIds: [] }, 7);

      expect(updated.tagIds).toEqual([]);
    });
  });

  describe('counterpart account (PUL-396)', () => {
    it('is written on insert and on update, and read back', async () => {
      const insert = query(row({ ...RESTAURANT, asset_id: 'pilier-3a' }));
      const update = query(row(RESTAURANT));
      const { repo } = setup({ transaction: [insert, update] });

      const created = await repo.insert({ ...CREATE, assetId: 'pilier-3a' });
      const updated = await repo.update('txn-1', { assetId: null });

      expect(insert.argsOf('insert')).toMatchObject([
        [{ asset_id: 'pilier-3a' }],
      ]);
      expect(created.assetId).toBe('pilier-3a');
      expect(update.argsOf('update')).toEqual([
        [{ asset_id: null, updated_at: expect.any(String) }],
      ]);
      expect(update.argsOf('eq')).toEqual([['id', 'txn-1']]);
      expect(updated.assetId).toBeNull();
    });

    it('refuses the account of someone else', async () => {
      const { repo } = setup({
        transaction: [query(pgError('P0001', 'Asset access denied'))],
      });

      await expect(
        repo.insert({ ...CREATE, assetId: 'other-asset' }),
      ).rejects.toMatchObject({ code: 'ERR_ASSET_NOT_FOUND' });
    });
  });
});
