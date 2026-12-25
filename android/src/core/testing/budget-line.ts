import type { BudgetLine } from "pulpe-shared";

/** An unpointed one-off expense, with no link to anything. */
export function budgetLine(overrides: Partial<BudgetLine> = {}): BudgetLine {
  return {
    id: "line-1",
    budgetId: "budget-1",
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    name: "Prévision",
    amount: 100,
    kind: "expense",
    recurrence: "one_off",
    isManuallyAdjusted: false,
    checkedAt: null,
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...overrides,
  };
}
