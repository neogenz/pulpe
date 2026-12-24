import type { QueryClient } from "@tanstack/react-query";

import { goalKeys } from "@/features/savings-goals/goals-queries";

import { budgetKeys, invalidateAfterBudgetWrite } from "./budget-queries";

/**
 * A write inside an existing month: its totals, the carry-over of the months
 * after it, and the goals it may count towards.
 */
export function refreshMonth(client: QueryClient) {
  return Promise.all([
    invalidateAfterBudgetWrite(client),
    client.invalidateQueries({ queryKey: goalKeys.all }),
  ]);
}

/** A write that may add months, or reach months the server chose. */
export function refreshAllMonths(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({ queryKey: budgetKeys.all }),
    client.invalidateQueries({ queryKey: goalKeys.all }),
  ]);
}
