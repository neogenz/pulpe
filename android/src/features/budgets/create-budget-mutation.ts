import { captureBudgetCreated } from "@/core/observability/product-events";
import {
  type BudgetCreate,
  budgetCreateSchema,
  budgetResponseSchema,
} from "pulpe-shared";
import { useMutation } from "@tanstack/react-query";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";
import { templateKeys } from "@/features/templates/template-queries";

import { refreshAllMonths } from "./refresh-after-write";

async function createBudget(payload: BudgetCreate) {
  return (
    await api.post(
      ENDPOINTS.budgets,
      payload,
      budgetResponseSchema,
      budgetCreateSchema,
    )
  ).data;
}

/**
 * A new budget changes which period counts as current, so the whole budget
 * prefix is swept rather than the new detail alone.
 */
export function useCreateBudget() {
  return useMutation({
    mutationFn: createBudget,
    // The new lines carry their template line's goal, and the template its usage.
    onSuccess: (_budget, _payload, _none, { client }) => {
      captureBudgetCreated();
      return Promise.all([
        refreshAllMonths(client),
        client.invalidateQueries({ queryKey: templateKeys.all }),
      ]);
    },
  });
}
