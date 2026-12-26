import { z } from 'zod';

const required = z.string().min(1);
const nullable = required.nullable();
const lineAmounts = { amount: nullable, original_amount: nullable };

/**
 * Every table whose amounts are encrypted with the key of the user. `scope` is
 * the column that ties a row to its owner: the user, or one of their months or
 * templates. The SQL function `rekey_user_encrypted_data` holds the same list and
 * refuses a payload that misses one of its tables.
 */
export const ENCRYPTED_TABLES = [
  {
    table: 'budget_line',
    scope: 'budget_id',
    columns: lineAmounts,
  },
  {
    table: 'transaction',
    scope: 'budget_id',
    columns: lineAmounts,
  },
  {
    table: 'template_line',
    scope: 'template_id',
    columns: lineAmounts,
  },
  {
    table: 'savings_goal',
    scope: 'user_id',
    columns: {
      target_amount: nullable,
      original_target_amount: nullable,
      initial_amount: nullable,
    },
  },
  {
    table: 'monthly_budget',
    scope: 'user_id',
    columns: { ending_balance: nullable },
  },
  {
    table: 'savings_goal_plan_withdrawal',
    scope: 'user_id',
    columns: { amount: required },
  },
  {
    table: 'asset_snapshot',
    scope: 'user_id',
    columns: { value: required },
  },
  {
    table: 'asset_transfer',
    scope: 'user_id',
    columns: { amount: required },
  },
] as const;

/** `id` and the encrypted columns of the table. */
export type EncryptedRow = { id: string } & Record<string, string | null>;

export type RekeyPayload = Record<
  (typeof ENCRYPTED_TABLES)[number]['table'],
  EncryptedRow[]
>;

/**
 * Strict on purpose: the database ignores an unknown column and reads a missing
 * one as NULL, so a typo would erase the amounts without an error.
 */
export const rekeyPayloadSchema = z.strictObject(
  Object.fromEntries(
    ENCRYPTED_TABLES.map(({ table, columns }) => [
      table,
      z.array(z.strictObject({ id: z.uuid(), ...columns })),
    ]),
  ),
) as unknown as z.ZodType<RekeyPayload>;
