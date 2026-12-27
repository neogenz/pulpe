import { describe, expect, it } from 'bun:test';
import type { PostgrestError } from '@supabase/supabase-js';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { mapWithdrawalRpcError } from './savings-goal-withdrawal-rpc.errors';

const refusal = (code: string, message: string, transactionId?: string) => {
  const error = { code, message } as PostgrestError;
  return {
    error,
    mapped: mapWithdrawalRpcError({
      error,
      operation: 'updateSavingsGoalWithdrawal',
      fallbackErrorDef: ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
      transactionId,
    }),
  };
};

const CONFLICT = 'ERR_SAVINGS_GOAL_WITHDRAWAL_CONFLICT';
const INVALID = 'ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID';
const ID = { id: 'txn-1' };

describe('mapWithdrawalRpcError', () => {
  it.each<[string, string, string, Record<string, unknown> | undefined]>([
    ['P0001', 'Savings goal balance changed', CONFLICT, undefined],
    ['40001', 'could not serialize access', CONFLICT, undefined],
    ['40P01', 'deadlock detected', CONFLICT, undefined],
    [
      'P0001',
      'Savings goal access denied',
      'ERR_SAVINGS_GOAL_NOT_FOUND',
      undefined,
    ],
    [
      'P0001',
      'Savings goal withdrawal not found',
      'ERR_TRANSACTION_NOT_FOUND',
      ID,
    ],
    ['P0001', 'Budget access denied', 'ERR_BUDGET_NOT_FOUND', undefined],
    ['P0001', 'Tag access denied', 'ERR_TAG_NOT_FOUND', undefined],
    ...[
      'Savings goal withdrawal must be an income',
      'Savings goal withdrawal allocation is immutable',
      'Savings goal withdrawal must realize its own forecast',
      'Savings goal withdrawal source changed',
    ].map((reason): [string, string, string, { reason: string }] => [
      'P0001',
      reason,
      INVALID,
      { reason },
    ]),
    ['XX000', 'internal error', 'ERR_TRANSACTION_UPDATE_FAILED', ID],
  ])('answers %s « %s » with %s', (sqlState, raised, code, details) => {
    // The client gets the constant text, never what the database adds to it.
    const { mapped, error } = refusal(sqlState, `${raised} (row 7)`, 'txn-1');

    expect(mapped.code).toBe(code);
    expect(mapped.details as unknown).toEqual(details);
    expect(mapped.cause).toBe(error);
    expect(mapped.loggingContext).toEqual({
      operation: 'updateSavingsGoalWithdrawal',
      entityId: 'txn-1',
    });
  });

  it('names no movement when the creation fails for an unknown reason', () => {
    const { mapped } = refusal('XX000', 'internal error');

    expect(mapped.code).toBe('ERR_TRANSACTION_UPDATE_FAILED');
    expect(mapped.details).toBeUndefined();
  });
});
