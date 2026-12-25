import { describe, it, expect } from 'bun:test';
import { ENCRYPTED_TABLES, rekeyPayloadsSchema } from './rpc-payload.schemas';

const CIPHERTEXT = 'A'.repeat(64);
const ID = '8a0f6c80-1234-4e5f-89ab-111111111111';

// What the database function reads, written out by hand: comparing the list
// with itself would prove nothing.
const NULLABLE = {
  p_budget_lines: ['amount', 'original_amount'],
  p_transactions: ['amount', 'original_amount'],
  p_template_lines: ['amount', 'original_amount'],
  p_savings_goals: [
    'target_amount',
    'original_target_amount',
    'initial_amount',
  ],
  p_monthly_budgets: ['ending_balance'],
};
const REQUIRED = {
  p_plan_withdrawals: ['amount'],
  p_asset_snapshots: ['value'],
  p_asset_transfers: ['amount'],
};
const COLUMNS: Record<string, string[]> = { ...NULLABLE, ...REQUIRED };
const EMPTY = Object.fromEntries(Object.keys(COLUMNS).map((arg) => [arg, []]));

const accepts = (payload: object) =>
  rekeyPayloadsSchema.safeParse({ ...EMPTY, ...payload }).success;
const rowOf = (arg: string, value: unknown = CIPHERTEXT) => ({
  id: ID,
  ...Object.fromEntries(COLUMNS[arg]!.map((column) => [column, value])),
});

describe('rekeyPayloadsSchema', () => {
  it('covers each table once and takes empty lists', () => {
    expect(ENCRYPTED_TABLES.map((entry) => entry.rpcArg).sort()).toEqual(
      Object.keys(COLUMNS).sort() as never,
    );
    expect(accepts({})).toBe(true);
    expect(accepts({ p_unknown: [] })).toBe(false);
    expect(rekeyPayloadsSchema.safeParse({}).success).toBe(false);
  });

  describe.each(Object.keys(COLUMNS))('%s', (arg) => {
    it('takes the columns the database function reads, as ciphertexts', () => {
      expect(accepts({ [arg]: [rowOf(arg)] })).toBe(true);
      expect(accepts({ [arg]: [rowOf(arg, '')] })).toBe(false);
      expect(accepts({ [arg]: [rowOf(arg, 1500)] })).toBe(false);
    });

    it('refuses a missing or an extra key, which SQL would read as NULL', () => {
      expect(accepts({ [arg]: [{ ...rowOf(arg), ammount: 'x' }] })).toBe(false);
      for (const column of COLUMNS[arg]!) {
        const { [column]: _missing, ...row } = rowOf(arg) as Record<
          string,
          unknown
        >;
        expect(accepts({ [arg]: [row] })).toBe(false);
      }
    });

    it('refuses an id that is not a uuid', () => {
      expect(accepts({ [arg]: [{ ...rowOf(arg), id: 'nope' }] })).toBe(false);
    });

    it('takes a null amount only where the column is nullable', () => {
      expect(accepts({ [arg]: [rowOf(arg, null)] })).toBe(arg in NULLABLE);
    });
  });
});
