import {
  type BudgetPeriod,
  moneyDifference,
  type SavingsGoalDeletionImpact,
  type SavingsGoalDeletionMode,
  type SavingsGoalFutureLine,
} from "pulpe-shared";

import {
  useBudgetDetails,
  useBudgetPeriods,
} from "@/features/budgets/budget-queries";
import {
  impactBetween,
  monthOf,
  withoutLines,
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

function useMonthDetails(period: { month: number; year: number } | null) {
  const periods = useBudgetPeriods(period?.year ?? null);
  return useBudgetDetails(
    period !== null && periods.data !== undefined
      ? selectBudgetIdForPeriod(periods.data, period)
      : null,
  );
}

/**
 * What the first month touched becomes once its prévisions among `lines` are
 * taken out: the movements they held still count, so it gives back only what
 * was planned beyond them. `null` while that month is loading.
 */
export function useAvailableAfterRemoving(
  first: SavingsGoalFutureLine | undefined,
  lines: SavingsGoalFutureLine[],
): DisponibleImpact | null {
  const details = useMonthDetails(first ?? null);
  if (details.data === undefined) return null;
  const month = monthOf(details.data);
  return impactBetween(
    month,
    withoutLines(month, new Set(lines.map((line) => line.budgetLineId))),
  );
}

/**
 * What a month becomes once a goal is deleted: its prévisions go or stay, and
 * their movements go with them only when asked. `null` while the month loads.
 */
export function useAvailableAfterDeletion(
  period: BudgetPeriod,
  deletion: SavingsGoalDeletionImpact | undefined,
  mode: SavingsGoalDeletionMode,
): DisponibleImpact | null {
  const details = useMonthDetails(deletion === undefined ? null : period);
  if (details.data === undefined || deletion === undefined) return null;
  const month = monthOf(details.data);
  if (mode === "goal_only") return impactBetween(month, month);
  const lineIds = new Set(
    deletion.budgets.flatMap((budget) =>
      budget.lines.map((line) => line.lineId),
    ),
  );
  const kept =
    mode === "goal_and_forecasts"
      ? month
      : {
          ...month,
          transactions: month.transactions.filter(
            (transaction) => !lineIds.has(transaction.budgetLineId ?? ""),
          ),
        };
  return impactBetween(month, withoutLines(kept, lineIds));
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
  const details = useMonthDetails(hasBudget ? { month, year } : null);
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
