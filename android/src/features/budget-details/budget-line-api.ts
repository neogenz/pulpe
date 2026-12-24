import {
  budgetLineCreateSchema,
  budgetLinePostponeResponseSchema,
  budgetLineResponseSchema,
  budgetLineUpdateSchema,
  type BudgetLineCreate,
  type BudgetLineUpdate,
} from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

export async function createBudgetLine(payload: BudgetLineCreate) {
  return (
    await api.post(
      ENDPOINTS.budgetLines,
      payload,
      budgetLineResponseSchema,
      budgetLineCreateSchema,
    )
  ).data;
}

export async function updateBudgetLine(payload: BudgetLineUpdate) {
  return (
    await api.patch(
      ENDPOINTS.budgetLine(payload.id),
      payload,
      budgetLineResponseSchema,
      budgetLineUpdateSchema,
    )
  ).data;
}

export function deleteBudgetLine(budgetLineId: string): Promise<void> {
  return api.deleteVoid(ENDPOINTS.budgetLine(budgetLineId));
}

/**
 * Moves a forecast to the month after its own. Both budgets change, which is
 * why the response names them — and why the caller gets the two ids back
 * rather than guessing which entries went stale.
 */
export function postponeBudgetLine(
  budgetLineId: string,
): Promise<{ sourceBudgetId: string; targetBudgetId: string }> {
  return api
    .post(
      ENDPOINTS.budgetLinePostpone(budgetLineId),
      undefined,
      budgetLinePostponeResponseSchema,
    )
    .then(({ data }) => ({
      sourceBudgetId: data.sourceBudgetId,
      targetBudgetId: data.targetBudgetId,
    }));
}
