import { describe, expect, it } from 'bun:test';
import { createBudgetLineSpreadListSchema } from './rpc-payload.schemas';

const ID = '123e4567-e89b-12d3-a456-426614174000';
const line = {
  budget_id: ID,
  name: 'Prime assurance',
  amount: 'AES-cipher-amount',
  kind: 'expense',
  recurrence: 'one_off',
  savings_goal_id: null,
  asset_id: null,
  account_id: null,
  original_amount: null,
  original_currency: null,
  target_currency: null,
  exchange_rate: null,
};

describe('createBudgetLineSpreadListSchema', () => {
  it.each([
    ['encrypted', {}],
    ['on an asset', { asset_id: ID }],
    ['on an account', { account_id: ID }],
    [
      'with its conversion',
      {
        original_amount: 'AES-cipher-original',
        original_currency: 'EUR',
        target_currency: 'CHF',
        exchange_rate: 0.96,
      },
    ],
  ])('passes a line %s', (_case, change) => {
    const payload = [{ ...line, ...change }];

    expect(createBudgetLineSpreadListSchema.parse(payload) as object).toEqual(
      payload,
    );
  });

  // SQL reads a missing key as NULL and ignores an unknown one.
  it.each([
    ['an unknown key', { spread_group_id: ID }, [0], 'unrecognized_keys'],
    [
      'a missing account key',
      { account_id: undefined },
      [0, 'account_id'],
      'invalid_type',
    ],
    ['an empty amount', { amount: '' }, [0, 'amount'], 'too_small'],
    [
      'an asset id that is no uuid',
      { asset_id: 'nope' },
      [0, 'asset_id'],
      'invalid_format',
    ],
  ])('refuses %s', (_case, change, path, code) => {
    expect(
      createBudgetLineSpreadListSchema.safeParse([{ ...line, ...change }]).error
        ?.issues,
    ).toMatchObject([{ path, code }]);
  });
});
