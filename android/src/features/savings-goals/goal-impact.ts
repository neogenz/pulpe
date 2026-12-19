import { moneyDifference } from "pulpe-shared";

import {
  useBudgetDetails,
  useBudgetPeriods,
} from "@/features/budgets/budget-queries";
import {
  impactBetween,
  monthOf,
  type DisponibleImpact,
} from "@/features/budget-details/month-impact";
import { selectBudgetIdForPeriod } from "@/features/current-month/current-month-view-model";
import {
  useTemplates,
  useTemplateSummaries,
} from "@/features/templates/template-queries";

interface MonthRef {
  month: number;
  year: number;
  /** The month's budget exists; otherwise it would start from the default model. */
  hasBudget: boolean;
}

/**
 * What a month's « disponible » becomes when its savings go up by `increase`
 * (negative: down). A month with a budget reads its own ledger; one without
 * starts from the default model, which is the figure it would be created with.
 * `null` while either is still loading.
 */
export function useAvailableAfterSaving(
  { month, year, hasBudget }: MonthRef,
  increase: number,
): DisponibleImpact | null {
  const periods = useBudgetPeriods(hasBudget ? year : null);
  const budgetId =
    hasBudget && periods.data !== undefined
      ? selectBudgetIdForPeriod(periods.data, { month, year })
      : null;
  const details = useBudgetDetails(budgetId);
  const templates = useTemplates();
  const defaultId = templates.data?.find((template) => template.isDefault)?.id;
  const summaries = useTemplateSummaries(
    defaultId === undefined ? [] : [defaultId],
  );

  const before = hasBudget
    ? details.data === undefined
      ? null
      : impactBetween(monthOf(details.data), monthOf(details.data)).before
    : defaultId === undefined
      ? null
      : (summaries.get(defaultId)?.available ?? null);
  if (before === null) return null;

  const after = moneyDifference(before, increase);
  const delta = moneyDifference(after, before);
  return {
    before,
    after,
    delta,
    tone: delta === 0 ? "neutral" : delta < 0 ? "over" : "ok",
  };
}
