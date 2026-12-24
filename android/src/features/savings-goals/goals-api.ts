import {
  type SavingsGoalCreate,
  savingsGoalCreateSchema,
  type SavingsGoalDeletionCommand,
  savingsGoalDeletionCommandSchema,
  savingsGoalDeletionImpactResponseSchema,
  savingsGoalFutureLinesResponseSchema,
  type SavingsGoalGenerationStop,
  savingsGoalGenerationStopSchema,
  savingsGoalGenerationStopResponseSchema,
  savingsGoalListResponseSchema,
  type SavingsGoalPlanApply,
  savingsGoalPlanApplyResponseSchema,
  type SavingsGoalPlanApplyResponse,
  savingsGoalPlanApplySchema,
  savingsGoalProgressResponseSchema,
  savingsGoalResponseSchema,
  type SavingsGoalUpdate,
  savingsGoalUpdateSchema,
  savingsGoalWithdrawalOptionsResponseSchema,
  savingsGoalWithdrawalsResponseSchema,
} from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

export async function fetchSavingsGoals() {
  return (await api.get(ENDPOINTS.savingsGoals, savingsGoalListResponseSchema))
    .data;
}

export async function fetchSavingsGoal(goalId: string) {
  return (
    await api.get(ENDPOINTS.savingsGoal(goalId), savingsGoalResponseSchema)
  ).data;
}

/**
 * Everything the detail screen says about where a goal stands — pace, gap,
 * projection — is computed server-side from the linked lines, so the client
 * never has to know which budgets fund it.
 */
export async function fetchSavingsGoalProgress(goalId: string) {
  return (
    await api.get(
      ENDPOINTS.savingsGoalProgress(goalId),
      savingsGoalProgressResponseSchema,
    )
  ).data;
}

/**
 * The whole envelope, not just `data`: the realised withdrawals live there, but
 * what was *announced* and not yet taken out lives in `planned` and `planOnly`,
 * and a screen that dropped them would show money leaving with no warning.
 */
export function fetchSavingsGoalWithdrawals(goalId: string) {
  return api.get(
    ENDPOINTS.savingsGoalWithdrawals(goalId),
    savingsGoalWithdrawalsResponseSchema,
  );
}

/**
 * The goals that have something to give, with what they hold. Its own endpoint
 * rather than the goals list: only this one carries balances, and the server
 * has already dropped the empty ones.
 */
export async function fetchSavingsGoalWithdrawalOptions() {
  return (
    await api.get(
      ENDPOINTS.savingsGoalWithdrawalOptions,
      savingsGoalWithdrawalOptionsResponseSchema,
    )
  ).data;
}

export async function fetchSavingsGoalFutureLines(goalId: string) {
  return (
    await api.get(
      ENDPOINTS.savingsGoalFutureLines(goalId),
      savingsGoalFutureLinesResponseSchema,
    )
  ).data;
}

/**
 * What deleting would take with it, asked before anything is written: a goal
 * can have forecasts spread over months of budgets, and the user is entitled to
 * see them before deciding what happens to them.
 */
export async function fetchSavingsGoalDeletionImpact(goalId: string) {
  return (
    await api.get(
      ENDPOINTS.savingsGoalDeletionImpact(goalId),
      savingsGoalDeletionImpactResponseSchema,
    )
  ).data;
}

export async function createSavingsGoal(payload: SavingsGoalCreate) {
  return (
    await api.post(
      ENDPOINTS.savingsGoals,
      payload,
      savingsGoalResponseSchema,
      savingsGoalCreateSchema,
    )
  ).data;
}

export async function updateSavingsGoal(input: {
  goalId: string;
  changes: SavingsGoalUpdate;
}) {
  return (
    await api.patch(
      ENDPOINTS.savingsGoal(input.goalId),
      input.changes,
      savingsGoalResponseSchema,
      savingsGoalUpdateSchema,
    )
  ).data;
}

/**
 * Deletion is a command, not a verb: the mode says what becomes of the
 * forecasts the goal generated, and the server refuses to guess.
 */
export function deleteSavingsGoal(input: {
  goalId: string;
  command: SavingsGoalDeletionCommand;
}): Promise<void> {
  return api.postVoid(
    ENDPOINTS.savingsGoalDeletion(input.goalId),
    input.command,
    savingsGoalDeletionCommandSchema,
  );
}

/**
 * Applying a simulated plan. The server recomputes the progression afterwards —
 * the client's simulation is a preview, never the authority.
 */
export function applySavingsGoalPlan(input: {
  goalId: string;
  plan: SavingsGoalPlanApply;
}): Promise<void> {
  return api
    .post<
      SavingsGoalPlanApplyResponse,
      SavingsGoalPlanApply
    >(ENDPOINTS.savingsGoalPlan(input.goalId), input.plan, savingsGoalPlanApplyResponseSchema, savingsGoalPlanApplySchema)
    .then(() => undefined);
}

/**
 * The explicit decision on forecasts a stopped goal still holds on future
 * months: keep them, unlinked, or take them out. Never applied automatically —
 * the money is reserved on budgets the user may still be counting on.
 */
export async function stopSavingsGoalGeneration(input: {
  goalId: string;
  decision: SavingsGoalGenerationStop;
}) {
  return (
    await api.post(
      ENDPOINTS.savingsGoalGenerationStop(input.goalId),
      input.decision,
      savingsGoalGenerationStopResponseSchema,
      savingsGoalGenerationStopSchema,
    )
  ).data.affectedCount;
}
