import { describe, expect, it } from 'bun:test';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { linkPatchForKind, throwIfLineWriteRefused } from './line-link';

const answerTo = (
  error: unknown,
  duplicate?: Parameters<typeof throwIfLineWriteRefused>[3],
) => {
  try {
    throwIfLineWriteRefused(
      error,
      'budget_line',
      { operation: 'createBudgetLine' },
      duplicate,
    );
    return 'left to the caller';
  } catch (refusal) {
    return refusal;
  }
};
const duplicate = {
  definition: ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_EXISTS,
  id: 'line-1',
};

describe('throwIfLineWriteRefused', () => {
  it('tells the client to retry the write a concurrent one rolled back', () => {
    const cause = { code: '40P01', message: 'deadlock detected' };

    expect(answerTo(cause)).toMatchObject({
      code: 'ERR_CONCURRENT_MODIFICATION',
      status: 409,
      details: { resource: 'budget_line' },
      cause,
    });
  });

  it('answers an id already taken only when the caller says how', () => {
    const cause = { code: '23505', message: 'duplicate key' };

    expect(answerTo(cause, duplicate)).toMatchObject({
      code: 'ERR_BUDGET_LINE_ALREADY_EXISTS',
      status: 409,
      details: { id: 'line-1' },
      cause,
    });
    expect(answerTo(cause)).toBe('left to the caller');
  });

  it('answers a refused link', () => {
    const cause = { code: 'P0001', message: 'Savings goal access denied' };

    expect(answerTo(cause)).toMatchObject({
      code: 'ERR_SAVINGS_GOAL_NOT_FOUND',
      status: 404,
      cause,
    });
  });

  it.each([null, { code: '08006', message: 'connection lost' }])(
    'leaves %p to the caller',
    (error) => {
      expect(answerTo(error, duplicate)).toBe('left to the caller');
    },
  );
});

describe('linkPatchForKind', () => {
  it('names no link when the patch changes neither the kind nor a link', () => {
    expect(linkPatchForKind({}, 'expense')).toStrictEqual({});
  });

  it('keeps the links the client set on a line that may carry them', () => {
    const links = { savingsGoalId: 'goal-1', assetId: 'asset-1' };

    expect(linkPatchForKind(links, 'saving')).toStrictEqual(links);
  });

  it('clears both links when the line stops being a saving', () => {
    expect(linkPatchForKind({ kind: 'expense' }, 'saving')).toStrictEqual({
      savingsGoalId: null,
      assetId: null,
    });
  });

  it('refuses a goal on a line that is not a saving', () => {
    expect(
      linkPatchForKind({ savingsGoalId: 'goal-1' }, 'income'),
    ).toStrictEqual({ savingsGoalId: null });
  });
});
