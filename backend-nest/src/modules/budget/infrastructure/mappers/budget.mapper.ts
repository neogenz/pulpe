import {
  type BudgetSparse,
  type BudgetDetailsResponse,
  type BudgetWithDetails as BudgetWithDetailsApi,
  type BudgetExportResponse,
  BudgetFormulas,
} from 'pulpe-shared';
import type {
  BudgetWithDetails,
  BudgetForExport,
  SparseBudgetItem,
} from '../../domain/budget.entity';

function toSparseApi({
  budget,
  requestedFields,
  aggregates,
  rollover,
}: SparseBudgetItem): BudgetSparse {
  const sparse: BudgetSparse = { id: budget.id };

  if (requestedFields.includes('month')) sparse.month = budget.month;
  if (requestedFields.includes('year')) sparse.year = budget.year;
  if (requestedFields.includes('rollover') && rollover !== undefined) {
    sparse.rollover = rollover;
  }

  if (aggregates) {
    if (requestedFields.includes('totalExpenses')) {
      sparse.totalExpenses = aggregates.totalExpenses;
    }
    if (requestedFields.includes('totalSavings')) {
      sparse.totalSavings = aggregates.totalSavings;
    }
    if (requestedFields.includes('totalIncome')) {
      sparse.totalIncome = aggregates.totalIncome;
    }
    if (requestedFields.includes('remaining')) {
      const available = BudgetFormulas.calculateAvailable(
        aggregates.totalIncome,
        rollover ?? 0,
      );
      sparse.remaining = BudgetFormulas.calculateEndingBalance(
        available,
        aggregates.totalExpenses,
      );
    }
  }

  return sparse;
}

export function toSparseApiList(items: SparseBudgetItem[]): BudgetSparse[] {
  return items.map(toSparseApi);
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
      history: composite.history ?? null,
      checkingDays: composite.checkingDays ?? {},
    },
  };
}

function toExportItem(composite: BudgetForExport): BudgetWithDetailsApi {
  return {
    ...composite.budget,
    rollover: composite.rollover,
    previousBudgetId: composite.previousBudgetId,
    remaining: composite.remaining,
    transactions: composite.transactions,
    budgetLines: composite.budgetLines,
    separatedAccounts: composite.separatedAccounts,
  };
}

export function toExportResponse(
  composites: BudgetForExport[],
): BudgetExportResponse {
  return {
    success: true,
    data: {
      exportDate: new Date().toISOString(),
      totalBudgets: composites.length,
      budgets: composites.map(toExportItem),
    },
  };
}
