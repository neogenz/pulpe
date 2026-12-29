import { describe, expect, it } from 'bun:test';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { pgError, row } from '@/test/fake-postgrest';
import { linkTags, updateTaggedEntity } from './tag-links.util';

describe('linkTags', () => {
  const PARAMS = {
    entityId: 'transaction-1',
    operation: 'createTransaction',
    fallbackErrorDef: ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
  };

  it('resolves when the insert succeeds', async () => {
    await linkTags(Promise.resolve({ error: null }), PARAMS);
  });

  it.each([
    ['23503', 'ERR_TAG_NOT_FOUND'],
    ['42501', 'ERR_TAG_NOT_FOUND'],
    ['08006', 'ERR_TRANSACTION_UPDATE_FAILED'],
  ])('answers %s with %s', async (sqlState, code) => {
    const { error } = pgError(sqlState)();

    await expect(
      linkTags(Promise.resolve({ error: error as never }), PARAMS),
    ).rejects.toMatchObject({
      code,
      cause: error,
      loggingContext: {
        operation: 'createTransaction',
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
