import type {
  BudgetSparse,
  BudgetDetailsResponse,
  BudgetWithDetails as ExportedBudget,
  BudgetExportResponse,
} from 'pulpe-shared';
import type {
  BudgetWithDetails,
  BudgetMonthSummary,
} from '../../domain/budget.entity';

/** The fields a client asked for, and `id`: the others were not computed. */
export function toSparseApi(
  summary: BudgetMonthSummary,
  fields: readonly string[],
): BudgetSparse {
  const { id, ...totals } = summary;
  const requested = Object.entries(totals).filter(([field]) =>
    fields.includes(field),
  );
  return { id, ...Object.fromEntries(requested) };
}

export function toBudgetDetailsResponse(
  composite: BudgetWithDetails,
): BudgetDetailsResponse {
  return {
    success: true,
    data: {
      budget: {
        ...composite.budget,
        rollover: composite.rollover,
        previousBudgetId: composite.previousBudgetId,
      },
      transactions: composite.transactions,
      budgetLines: composite.budgetLines,
      separatedAccounts: composite.separatedAccounts,
      history: composite.history,
      checkingDays: composite.checkingDays,
    },
  };
}

export function toExportResponse(
  budgets: ExportedBudget[],
): BudgetExportResponse {
  return {
    success: true,
    data: {
      exportDate: new Date().toISOString(),
      totalBudgets: budgets.length,
      budgets,
    },
  };
}
