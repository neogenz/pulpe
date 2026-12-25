import { describe, expect, it } from 'bun:test';
import {
  createSavingsGoalWithdrawalPayloadSchema,
  updateSavingsGoalWithdrawalPayloadSchema,
} from './rpc-payload.schemas';

const ID = '123e4567-e89b-12d3-a456-426614174000';
const withdrawal = {
  budget_id: ID,
  budget_line_id: null,
  account_id: null,
  name: 'Retrait Maison',
  amount: 'AES-cipher-amount',
  original_amount: null,
  original_currency: null,
  target_currency: null,
  exchange_rate: null,
  kind: 'income',
  transaction_date: '2026-08-02T12:00:00+00:00',
  checked_at: null,
};

describe('createSavingsGoalWithdrawalPayloadSchema', () => {
  it.each([
    ['encrypted', {}],
    ['on an account', { account_id: ID }],
    ['allocated to the forecast it realizes', { budget_line_id: ID }],
  ])('passes a withdrawal %s', (_case, change) => {
    const payload = { ...withdrawal, ...change };

    expect(
      createSavingsGoalWithdrawalPayloadSchema.parse(payload) as object,
    ).toEqual(payload);
  });

  it.each([
    ['an amount in plain text', { amount: 4500 }, ['amount'], 'invalid_type'],
    ['another kind', { kind: 'expense' }, ['kind'], 'invalid_value'],
    [
      'the goal, which the database function writes itself',
      { source_savings_goal_id: ID },
      [],
      'unrecognized_keys',
    ],
  ])('refuses %s', (_case, change, path, code) => {
    expect(
      createSavingsGoalWithdrawalPayloadSchema.safeParse({
        ...withdrawal,
        ...change,
      }).error?.issues,
    ).toMatchObject([{ path, code }]);
  });
});

describe('updateSavingsGoalWithdrawalPayloadSchema', () => {
  it.each([
    ['one field', { name: 'Retrait Maison' }],
    ['an account removed', { account_id: null }],
    [
      'a conversion removed',
      { original_amount: null, original_currency: null },
    ],
  ])('passes %s', (_case, patch) => {
    expect(
      updateSavingsGoalWithdrawalPayloadSchema.parse(patch) as object,
    ).toEqual(patch);
  });

  it.each([
    ['another kind', { kind: 'income' }, [], 'unrecognized_keys'],
    ['another forecast', { budget_line_id: ID }, [], 'unrecognized_keys'],
    ['an amount in plain text', { amount: 4500 }, ['amount'], 'invalid_type'],
    [
      'a budget id that is no uuid',
      { budget_id: 'not-a-uuid' },
      ['budget_id'],
      'invalid_format',
    ],
  ])('refuses %s', (_case, patch, path, code) => {
    expect(
      updateSavingsGoalWithdrawalPayloadSchema.safeParse(patch).error?.issues,
    ).toMatchObject([{ path, code }]);
  });
});
