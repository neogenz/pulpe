import { BudgetFormulas } from 'pulpe-shared';
import type { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { separatedSections } from '@modules/budget/domain/separated-sections';
import { ok, type TestDatabase } from './integration-harness';

/** The budget side of a month, summed as an installed app does from its details, without the use case that serves them. */
export async function budgetSide(
  budgets: SupabaseBudgetRepository,
  budgetId: string,
) {
  const data = await budgets.fetchBudgetData(budgetId);
  const { budgetLines, transactions, separatedAccounts } = separatedSections(
    data.budgetLines,
    data.transactions,
    data.accounts,
  );
  const { rollover } = BudgetFormulas.calculateRollover(
    await budgets.fetchBudgets(),
    budgetId,
  );
  return {
    /** « Disponible à dépenser » */
    available: BudgetFormulas.calculateAllMetrics(
      budgetLines,
      transactions,
      rollover,
    ).remaining,
    checked: BudgetFormulas.calculateRealizedBalance(
      budgetLines,
      transactions,
      rollover,
    ),
    rollover,
    separatedAccounts,
  };
}

/** The balance a recalculation stored for that month, still encrypted. */
export async function storedEndingBalance(
  db: TestDatabase,
  budgetId: string,
): Promise<string | null> {
  const budget = await ok(
    db.admin
      .from('monthly_budget')
      .select('ending_balance')
      .eq('id', budgetId)
      .single(),
  );
  return budget.ending_balance;
}
