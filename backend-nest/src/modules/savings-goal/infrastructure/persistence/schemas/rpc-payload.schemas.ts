import { z } from 'zod';
import {
  exchangeRateWirePositive,
  supportedCurrencySchema,
} from 'pulpe-shared';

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

export type ApplySavingsGoalPlanLine = z.infer<
  typeof applySavingsGoalPlanLineSchema
>;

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

export type ApplySavingsGoalPlanWithdrawal = z.infer<
  typeof applySavingsGoalPlanWithdrawalSchema
>;

// reconcile_savings_goal_target_date (PUL-313) — le repository chiffre tous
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
    exchange_rate: exchangeRateWirePositive.nullable().optional(),
    initial_amount: z.string().min(1).nullable().optional(),
  })
  .strict();

export type ReconcileSavingsGoalTargetDatePatch = z.infer<
  typeof reconcileSavingsGoalTargetDatePatchSchema
>;

export const reconcileSavingsGoalTargetDateResponseSchema = z.object({
  goal: z
    .object({
      id: z.uuid(),
      user_id: z.uuid(),
      name: z.string(),
      start_date: z.iso.date().nullable(),
      target_amount: z.string().nullable(),
      target_date: z.iso.date().nullable(),
      status: z.enum(['ACTIVE', 'COMPLETED', 'PAUSED']),
      created_at: z.string(),
      updated_at: z.string(),
      original_target_amount: z.string().nullable(),
      original_currency: z.string().nullable(),
      target_currency: z.string().nullable(),
      exchange_rate: z.coerce.number().nullable(),
      initial_amount: z.string().nullable(),
    })
    .passthrough(),
  affected_line_ids: z.array(z.uuid()),
  touched_budget_ids: z.array(z.uuid()),
});

export type ReconcileSavingsGoalTargetDateResponse = z.infer<
  typeof reconcileSavingsGoalTargetDateResponseSchema
>;

// get/apply_savings_goal_deletion (PUL-319). Amounts are still ciphertexts at
// this boundary and are decrypted only by the repository.
const deletionRevisionEntrySchema = z
  .object({
    id: z.uuid(),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .strict();

const deletionRevisionSchema = z
  .object({
    templateLines: z.array(deletionRevisionEntrySchema),
    budgetLines: z.array(deletionRevisionEntrySchema),
    transactions: z.array(deletionRevisionEntrySchema),
  })
  .strict();

const deletionTransactionSchema = z
  .object({
    id: z.uuid(),
    budgetId: z.uuid(),
    budgetLineId: z.uuid(),
    name: z.string(),
    amount: z.string().nullable(),
    kind: z.enum(['income', 'expense', 'saving']),
    transactionDate: z.iso.datetime({ offset: true }),
    checkedAt: z.iso.datetime({ offset: true }).nullable(),
    createdAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }),
    originalAmount: z.string().nullable(),
    originalCurrency: z.string().nullable(),
    targetCurrency: z.string().nullable(),
    exchangeRate: z.number().nullable(),
  })
  .strict();

const deletionBudgetLineSchema = z
  .object({
    lineId: z.uuid(),
    name: z.string(),
    amount: z.string().nullable(),
    recurrence: z.enum(['fixed', 'one_off']),
    checkedAt: z.iso.datetime({ offset: true }).nullable(),
    updatedAt: z.iso.datetime({ offset: true }),
    transactions: z.array(deletionTransactionSchema),
  })
  .strict();

// PUL-329 — revenus provenant de l'objectif. Conservés par tous les modes de
// suppression, donc absents de la révision : ils n'ont rien à concourir.
const deletionWithdrawalSchema = z
  .object({
    transactionId: z.uuid(),
    budgetId: z.uuid(),
    name: z.string(),
    transactionDate: z.iso.datetime({ offset: true }),
    amount: z.string().nullable(),
  })
  .strict();

export const savingsGoalDeletionImpactRpcSchema = z
  .object({
    goalId: z.uuid(),
    templateLines: z.array(
      z
        .object({
          lineId: z.uuid(),
          templateId: z.uuid(),
          templateName: z.string(),
          name: z.string(),
          amount: z.string().nullable(),
          recurrence: z.enum(['fixed', 'one_off']),
          updatedAt: z.iso.datetime({ offset: true }),
        })
        .strict(),
    ),
    budgets: z.array(
      z
        .object({
          budgetId: z.uuid(),
          month: z.number().int().min(1).max(12),
          year: z.number().int(),
          lines: z.array(deletionBudgetLineSchema),
        })
        .strict(),
    ),
    withdrawals: z.array(deletionWithdrawalSchema),
    revision: deletionRevisionSchema,
  })
  .strict();
export type SavingsGoalDeletionImpactRpc = z.infer<
  typeof savingsGoalDeletionImpactRpcSchema
>;

export const savingsGoalDeletionResultRpcSchema = z.array(
  z.object({ budget_id: z.uuid() }).strict(),
);
