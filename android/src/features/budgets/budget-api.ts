import {
  type BudgetGenerate,
  type BudgetDetailsResponse,
  earlierSeparatedMovementsResponseSchema,
  budgetGenerateResponseSchema,
  budgetGenerateSchema,
  budgetDeletionImpactResponseSchema,
  budgetDetailsResponseSchema,
  budgetSparseListResponseSchema,
} from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

export type BudgetDetails = BudgetDetailsResponse["data"];

/** The same fieldset as `BudgetService.defaultSparseFields`. */
const SPARSE_FIELDS =
  "month,year,totalIncome,totalExpenses,totalSavings,rollover,remaining";
export const BUDGET_PAGE_SIZE = 36;

export function generateBudgets(payload: BudgetGenerate) {
  return api.post(
    ENDPOINTS.budgetsGenerate,
    payload,
    budgetGenerateResponseSchema,
    budgetGenerateSchema,
  );
}

/**
 * One ordered history page. The dashboard resolves its current period through
 * the smaller yearly query below, so neither surface depends on an unbounded
 * account history.
 */
export async function fetchBudgetListPage(offset: number) {
  return (
    await api.get(ENDPOINTS.budgets, budgetSparseListResponseSchema, {
      fields: SPARSE_FIELDS,
      limit: BUDGET_PAGE_SIZE,
      offset,
    })
  ).data;
}

/** Period-only lookup used by dashboards and detail navigation without history. */
export async function fetchBudgetPeriods(year: number) {
  return (
    await api.get(ENDPOINTS.budgets, budgetSparseListResponseSchema, {
      fields: "month,year",
      year,
    })
  ).data;
}

/** One call for the budget, its lines and its transactions — plus the rollover. */
export async function fetchBudgetDetails(budgetId: string) {
  return (
    await api.get(
      ENDPOINTS.budgetDetails(budgetId),
      budgetDetailsResponseSchema,
    )
  ).data;
}

/** The separated accounts' movements still to point in the months before this one, most recent first. */
export async function fetchEarlierSeparatedMovements(budgetId: string) {
  return (
    await api.get(
      ENDPOINTS.budgetEarlierSeparated(budgetId),
      earlierSeparatedMovementsResponseSchema,
    )
  ).data;
}

/** What deleting the month takes with it, read before the user confirms. */
export async function fetchBudgetDeletionImpact(budgetId: string) {
  return (
    await api.get(
      ENDPOINTS.budgetDeletionImpact(budgetId),
      budgetDeletionImpactResponseSchema,
    )
  ).data;
}
