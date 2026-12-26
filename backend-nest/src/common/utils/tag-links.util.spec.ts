import { describe, expect, it, jest } from 'bun:test';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import {
  fetchTagIds,
  replaceTagLinks,
  updateTaggedEntity,
} from './tag-links.util';

const replaceParams = {
  entityId: 'transaction-1',
  operation: 'updateTransaction',
  entityType: 'transaction_tag',
  userId: 'user-1',
  fallbackErrorDef: ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
};

describe('replaceTagLinks', () => {
  it('should resolve when the RPC succeeds', async () => {
    await expect(
      replaceTagLinks(Promise.resolve({ error: null }), replaceParams),
    ).resolves.toBeUndefined();
  });

  for (const code of ['23503', '42501']) {
    it(`should map ${code} to TAG_NOT_FOUND`, async () => {
      const error = { code, message: 'tag rejected' };
      await expect(
        replaceTagLinks(Promise.resolve({ error }), replaceParams),
      ).rejects.toMatchObject({
        code: 'ERR_TAG_NOT_FOUND',
        cause: error,
        loggingContext: {
          operation: 'updateTransaction',
          entityId: 'transaction-1',
          entityType: 'transaction_tag',
          userId: 'user-1',
        },
      });
    });
  }

  it('should map other errors to the caller fallback definition', async () => {
    const error = { code: '08006', message: 'connection lost' };
    await expect(
      replaceTagLinks(Promise.resolve({ error }), replaceParams),
    ).rejects.toMatchObject({
      code: 'ERR_TRANSACTION_UPDATE_FAILED',
      cause: error,
    });
  });
});

describe('updateTaggedEntity', () => {
  const params = {
    entityId: 'line-1',
    operation: 'updateBudgetLine',
    entityType: 'budget_line',
    parentNotFoundMessage: 'Budget line not found',
    notFoundErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
    fallbackErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
    duplicateErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_EXISTS,
  };

  it('should return the row from the atomic RPC', async () => {
    const row = { id: 'line-1', name: 'Updated' };
    await expect(
      updateTaggedEntity(Promise.resolve({ data: row, error: null }), params),
    ).resolves.toEqual(row);
  });

  it.each([
    ['P0001', 'Budget line not found', 'ERR_BUDGET_LINE_NOT_FOUND'],
    ['23503', 'tag rejected', 'ERR_TAG_NOT_FOUND'],
    ['42501', 'tag rejected', 'ERR_TAG_NOT_FOUND'],
    ['23505', 'duplicate', 'ERR_BUDGET_LINE_ALREADY_EXISTS'],
    ['P0001', 'Savings goal access denied', 'ERR_SAVINGS_GOAL_NOT_FOUND'],
    // An arbitrated deadlock is a conflict that the client replays.
    ['40P01', 'deadlock detected', 'ERR_CONCURRENT_MODIFICATION'],
    ['08006', 'connection lost', 'ERR_BUDGET_LINE_UPDATE_FAILED'],
  ])('should map %s « %s » to %s', async (code, message, expected) => {
    const error = { code, message };
    await expect(
      updateTaggedEntity(Promise.resolve({ data: null, error }), params),
    ).rejects.toMatchObject({ code: expected, cause: error });
  });
});

describe('fetchTagIds', () => {
  it('should return tag ids from the junction rows', async () => {
    const supabase = {
      from: jest.fn().mockReturnValue({
        select: () => ({
          eq: jest.fn().mockResolvedValue({
            data: [{ tag_id: 'tag-1' }, { tag_id: 'tag-2' }],
            error: null,
          }),
        }),
      }),
    } as unknown as AuthenticatedSupabaseClient;

    const result = await fetchTagIds(
      supabase,
      {
        junctionTable: 'transaction_tag',
        fkColumn: 'transaction_id',
      },
      'transaction-1',
      'toggleCheck',
      ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
    );

    expect(result).toEqual(['tag-1', 'tag-2']);
  });

  it('should wrap a refetch error with the caller fallback definition', async () => {
    const error = { code: '08006', message: 'connection lost' };
    const supabase = {
      from: jest.fn().mockReturnValue({
        select: () => ({
          eq: jest.fn().mockResolvedValue({ data: null, error }),
        }),
      }),
    } as unknown as AuthenticatedSupabaseClient;

    await expect(
      fetchTagIds(
        supabase,
        {
          junctionTable: 'budget_line_tag',
          fkColumn: 'budget_line_id',
        },
        'line-1',
        'toggleCheck',
        ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
      ),
    ).rejects.toMatchObject({
      code: 'ERR_BUDGET_LINE_UPDATE_FAILED',
      cause: error,
      loggingContext: { entityType: 'budget_line_tag' },
    });
  });
});
