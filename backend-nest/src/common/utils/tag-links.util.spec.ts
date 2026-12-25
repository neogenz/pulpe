import { describe, expect, it } from 'bun:test';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { fakeSupabase, pgError, query, row } from '@/test/fake-postgrest';
import {
  fetchTagIds,
  replaceTagLinks,
  updateTaggedEntity,
} from './tag-links.util';

describe('replaceTagLinks', () => {
  const PARAMS = {
    entityId: 'transaction-1',
    operation: 'updateTransaction',
    fallbackErrorDef: ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
  };

  it('resolves when the RPC succeeds', async () => {
    await replaceTagLinks(Promise.resolve({ error: null }), PARAMS);
  });

  it.each([
    ['23503', 'ERR_TAG_NOT_FOUND'],
    ['42501', 'ERR_TAG_NOT_FOUND'],
    ['08006', 'ERR_TRANSACTION_UPDATE_FAILED'],
  ])('answers %s with %s', async (sqlState, code) => {
    const { error } = pgError(sqlState)();

    await expect(
      replaceTagLinks(Promise.resolve({ error: error as never }), PARAMS),
    ).rejects.toMatchObject({
      code,
      cause: error,
      loggingContext: {
        operation: 'updateTransaction',
        entityId: 'transaction-1',
      },
    });
  });
});

describe('updateTaggedEntity', () => {
  const PARAMS = {
    entityId: 'line-1',
    operation: 'updateBudgetLine',
    resource: 'budget_line',
    parentNotFoundMessage: 'Budget line not found',
    notFoundErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
    fallbackErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
    duplicateErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_EXISTS,
  };
  const answering = (answer: ReturnType<ReturnType<typeof row>>) =>
    updateTaggedEntity(Promise.resolve(answer as never), PARAMS);

  it('returns the row of the RPC', async () => {
    const updated = { id: 'line-1', name: 'Updated' };

    expect(await answering(row(updated)())).toEqual(updated);
  });

  it.each([
    ['P0001', 'Budget line not found', 'ERR_BUDGET_LINE_NOT_FOUND'],
    ['P0001', 'Savings goal access denied', 'ERR_SAVINGS_GOAL_NOT_FOUND'],
    ['23503', '', 'ERR_TAG_NOT_FOUND'],
    ['42501', '', 'ERR_TAG_NOT_FOUND'],
    ['23505', '', 'ERR_BUDGET_LINE_ALREADY_EXISTS'],
    ['08006', '', 'ERR_BUDGET_LINE_UPDATE_FAILED'],
  ])('answers %s %s with %s', async (sqlState, message, code) => {
    const answer = pgError(sqlState, message)();

    await expect(answering(answer)).rejects.toMatchObject({
      code,
      cause: answer.error,
    });
  });

  it('answers a deadlock with a conflict the client replays', async () => {
    await expect(answering(pgError('40P01')())).rejects.toMatchObject({
      code: 'ERR_CONCURRENT_MODIFICATION',
      details: { resource: 'budget_line' },
      cause: { code: '40P01' },
    });
  });
});

describe('fetchTagIds', () => {
  const tagIdsOf = (read: ReturnType<typeof query>) =>
    fetchTagIds(
      fakeSupabase({ transaction_tag: [read] }).client,
      { junctionTable: 'transaction_tag', fkColumn: 'transaction_id' },
      'transaction-1',
      'toggleCheck',
      ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
    );

  it('returns the tags linked to the entity', async () => {
    const read = query(row([{ tag_id: 'tag-1' }, { tag_id: 'tag-2' }]));

    expect(await tagIdsOf(read)).toEqual(['tag-1', 'tag-2']);
    expect(read.argsOf('eq')).toEqual([['transaction_id', 'transaction-1']]);
  });

  it('answers a failed read with the error of the caller', async () => {
    await expect(tagIdsOf(query(pgError('08006')))).rejects.toMatchObject({
      code: 'ERR_TRANSACTION_UPDATE_FAILED',
      cause: { code: '08006' },
      loggingContext: { operation: 'toggleCheck' },
    });
  });
});
