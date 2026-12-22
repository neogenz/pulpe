import type { NamedSideAccount } from '@common/utils/side-accounts';

export const BUDGET_AVAILABLE_PREVIEW_PORT = Symbol(
  'BUDGET_AVAILABLE_PREVIEW_PORT',
);

export interface BudgetAvailablePreviewPort {
  /**
   * « Disponible à dépenser » of `month`/`year` as stored now and once
   * `sideAccounts` apply: the `ending_balance` of every budget of `budgetIds`
   * and of that month is recomputed with them, the others stay as stored.
   * Nothing is written. `null` without a budget that month.
   */
  previewAvailable(input: {
    userId: string;
    month: number;
    year: number;
    payDayOfMonth: number;
    budgetIds: readonly string[];
    sideAccounts: readonly NamedSideAccount[];
  }): Promise<{ before: number; after: number } | null>;
}
