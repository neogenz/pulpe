import { z } from 'zod';
import { supportedCurrencySchema } from 'pulpe-shared';

// ----------------------------------------------------------------------------
// apply_savings_goal_plan_with_destinations — JSONB item shapes (PUL-12 plan apply).
//
// One `line` item = one budget_line UPDATE. `amount` is an AES-256-GCM ciphertext produced via
// ENCRYPTION_PORT and stored as-is by the RPC (no SQL-side crypto). The column
// lists match the `jsonb_to_recordset(...)` signatures in migration
// 20260808150000_add_plan_withdrawal_destinations.
//
// `.strict()` rejects extra keys so a typo can't silently NULL an encrypted
// column (ADR-0007 / supabase.md RPC rule).
// ----------------------------------------------------------------------------
export const applySavingsGoalPlanLineSchema = z
  .object({
    budget_line_id: z.uuid(),
    amount: z.string().min(1),
  })
  .strict();

export const applySavingsGoalPlanLineListSchema = z.array(
  applySavingsGoalPlanLineSchema,
);

export const applySavingsGoalPlanWithdrawalSchema = z
  .object({
    month: z.number().int().min(1).max(12),
    year: z.number().int(),
    /** `null` supprime l'ajustement existant. */
    amount: z.string().min(1).nullable(),
    destination: z.enum(['goal_only', 'linked_income']),
  })
  .strict();

export const applySavingsGoalPlanWithdrawalListSchema = z.array(
  applySavingsGoalPlanWithdrawalSchema,
);

// release_savings_goal_lines, `p_goal_patch` (PUL-313) — le repository chiffre tous
// les montants avant de franchir la frontière RPC. `target_date` est requis :
// cette commande n'existe que pour une échéance non nulle avancée.
export const reconcileSavingsGoalTargetDatePatchSchema = z
  .object({
    name: z.string().min(1).optional(),
    start_date: z.iso.date().nullable().optional(),
    target_amount: z.string().min(1).nullable().optional(),
    target_date: z.iso.date(),
    status: z.enum(['ACTIVE', 'COMPLETED', 'PAUSED']).optional(),
    original_target_amount: z.string().min(1).nullable().optional(),
    original_currency: supportedCurrencySchema.nullable().optional(),
    target_currency: supportedCurrencySchema.nullable().optional(),
    exchange_rate: z.number().positive().nullable().optional(),
    initial_amount: z.string().min(1).nullable().optional(),
  })
  .strict();
