import { describe, expect, it } from 'bun:test';
import {
  applySavingsGoalPlanLineListSchema,
  reconcileSavingsGoalTargetDatePatchSchema,
} from './rpc-payload.schemas';

const ID = '123e4567-e89b-12d3-a456-426614174000';

describe('applySavingsGoalPlanLineListSchema', () => {
  const line = { budget_line_id: ID, amount: 'AES-cipher-amount' };

  it('passes the encrypted amount of each line', () => {
    expect(applySavingsGoalPlanLineListSchema.parse([line])).toEqual([line]);
  });

  it.each([
    ['an unknown key', { savings_goal_id: ID }, [0], 'unrecognized_keys'],
    [
      'a line id that is no uuid',
      { budget_line_id: 'not-a-uuid' },
      [0, 'budget_line_id'],
      'invalid_format',
    ],
    ['an empty amount', { amount: '' }, [0, 'amount'], 'too_small'],
  ])('refuses %s', (_case, change, path, code) => {
    expect(
      applySavingsGoalPlanLineListSchema.safeParse([{ ...line, ...change }])
        .error?.issues,
    ).toMatchObject([{ path, code }]);
  });
});

describe('reconcileSavingsGoalTargetDatePatchSchema', () => {
  const patch = {
    name: 'Maison proche',
    target_date: '2030-03-15',
    target_amount: 'AES-cipher-target',
    initial_amount: 'AES-cipher-initial',
    status: 'ACTIVE' as const,
  };

  it('passes an encrypted patch with the new date', () => {
    expect(reconcileSavingsGoalTargetDatePatchSchema.parse(patch)).toEqual(
      patch,
    );
  });

  it.each([
    [
      'an amount in plain text',
      { target_amount: 5000 },
      ['target_amount'],
      'invalid_type',
    ],
    ['an unknown key', { reconciliation: {} }, [], 'unrecognized_keys'],
  ])('refuses %s', (_case, change, path, code) => {
    expect(
      reconcileSavingsGoalTargetDatePatchSchema.safeParse({
        ...patch,
        ...change,
      }).error?.issues,
    ).toMatchObject([{ path, code }]);
  });
});
