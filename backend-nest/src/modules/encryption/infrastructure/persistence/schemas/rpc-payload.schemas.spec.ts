import { describe, it, expect } from 'bun:test';
import { ENCRYPTED_TABLES, rekeyPayloadSchema } from './rpc-payload.schemas';

const CIPHERTEXT = 'A'.repeat(64);
const ID = '8a0f6c80-1234-4e5f-89ab-111111111111';

// What the database function reads, written out by hand: comparing the list
// with itself would prove nothing.
const NULLABLE = {
  budget_line: ['amount', 'original_amount'],
  transaction: ['amount', 'original_amount'],
  template_line: ['amount', 'original_amount'],
  savings_goal: ['target_amount', 'original_target_amount', 'initial_amount'],
  monthly_budget: ['ending_balance'],
};
const REQUIRED = {
  savings_goal_plan_withdrawal: ['amount'],
  asset_snapshot: ['value'],
  asset_transfer: ['amount'],
};
const COLUMNS: Record<string, string[]> = { ...NULLABLE, ...REQUIRED };
const EMPTY = Object.fromEntries(
  Object.keys(COLUMNS).map((table) => [table, []]),
);

const accepts = (payload: object) =>
  rekeyPayloadSchema.safeParse({ ...EMPTY, ...payload }).success;
const rowOf = (table: string, value: unknown = CIPHERTEXT) => ({
  id: ID,
  ...Object.fromEntries(COLUMNS[table]!.map((column) => [column, value])),
});

describe('rekeyPayloadSchema', () => {
  it('covers each table once and takes empty lists', () => {
    expect(ENCRYPTED_TABLES.map((entry) => entry.table).sort()).toEqual(
      Object.keys(COLUMNS).sort() as never,
    );
    expect(accepts({})).toBe(true);
    expect(accepts({ unknown_table: [] })).toBe(false);
    expect(rekeyPayloadSchema.safeParse({}).success).toBe(false);
  });

  describe.each(Object.keys(COLUMNS))('%s', (table) => {
    it('takes the columns the database function reads, as ciphertexts', () => {
      expect(accepts({ [table]: [rowOf(table)] })).toBe(true);
      expect(accepts({ [table]: [rowOf(table, '')] })).toBe(false);
      expect(accepts({ [table]: [rowOf(table, 1500)] })).toBe(false);
    });

    it('refuses a missing or an extra key, which SQL would read as NULL', () => {
      expect(accepts({ [table]: [{ ...rowOf(table), ammount: 'x' }] })).toBe(
        false,
      );
      for (const column of COLUMNS[table]!) {
        const { [column]: _missing, ...row } = rowOf(table) as Record<
          string,
          unknown
        >;
        expect(accepts({ [table]: [row] })).toBe(false);
      }
    });

    it('refuses an id that is not a uuid', () => {
      expect(accepts({ [table]: [{ ...rowOf(table), id: 'nope' }] })).toBe(
        false,
      );
    });

    it('takes a null amount only where the column is nullable', () => {
      expect(accepts({ [table]: [rowOf(table, null)] })).toBe(
        table in NULLABLE,
      );
    });
  });
});
