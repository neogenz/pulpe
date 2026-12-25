import { z } from 'zod';

const required = z.string().min(1);
const nullable = required.nullable();
const lineAmounts = { amount: nullable, original_amount: nullable };

/**
 * Every table whose amounts are encrypted with the key of the user. `scope` is
 * the column that ties a row to its owner: the user, or one of their months or
 * templates. A table missing here becomes unreadable at the next PIN change.
 * `user_reconciliation` holds one amount per user and travels on its own.
 */
export const ENCRYPTED_TABLES = [
  {
    table: 'budget_line',
    rpcArg: 'p_budget_lines',
    scope: 'budget_id',
    columns: lineAmounts,
  },
  {
    table: 'transaction',
    rpcArg: 'p_transactions',
    scope: 'budget_id',
    columns: lineAmounts,
  },
  {
    table: 'template_line',
    rpcArg: 'p_template_lines',
    scope: 'template_id',
    columns: lineAmounts,
  },
  {
    table: 'savings_goal',
    rpcArg: 'p_savings_goals',
    scope: 'user_id',
    columns: {
      target_amount: nullable,
      original_target_amount: nullable,
      initial_amount: nullable,
    },
  },
  {
    table: 'monthly_budget',
    rpcArg: 'p_monthly_budgets',
    scope: 'user_id',
    columns: { ending_balance: nullable },
  },
  {
    table: 'savings_goal_plan_withdrawal',
    rpcArg: 'p_plan_withdrawals',
    scope: 'user_id',
    columns: { amount: required },
  },
  {
    table: 'asset_snapshot',
    rpcArg: 'p_asset_snapshots',
    scope: 'user_id',
    columns: { value: required },
  },
  {
    table: 'asset_transfer',
    rpcArg: 'p_asset_transfers',
    scope: 'user_id',
    columns: { amount: required },
  },
] as const;

/** `id` and the encrypted columns of the table. */
export type EncryptedRow = { id: string } & Record<string, string | null>;

export type RekeyPayloads = Record<
  (typeof ENCRYPTED_TABLES)[number]['rpcArg'],
  EncryptedRow[]
>;

/**
 * Strict on purpose: `jsonb_to_recordset` ignores an unknown key and reads a
 * missing one as NULL, so a typo would erase the amounts without an error.
 */
export const rekeyPayloadsSchema = z.strictObject(
  Object.fromEntries(
    ENCRYPTED_TABLES.map(({ rpcArg, columns }) => [
      rpcArg,
      z.array(z.strictObject({ id: z.uuid(), ...columns })),
    ]),
  ),
) as unknown as z.ZodType<RekeyPayloads>;
