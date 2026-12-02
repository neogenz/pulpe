import type { NamedSideAccount } from '@common/utils/side-accounts';

export const BUDGET_RECALCULATION_PORT = Symbol('BUDGET_RECALCULATION_PORT');

export interface EndingBalanceResult {
  budgetId: string;
  endingBalance: number;
}

export interface BudgetRecalculationPort {
  recalculate(budgetId: string): Promise<void>;
}

export const BUDGET_PRECOMPUTED_RECALCULATION_PORT = Symbol(
  'BUDGET_PRECOMPUTED_RECALCULATION_PORT',
);

/** Recalculation split in two, for a write that must not fail halfway. */
export interface PrecomputedBudgetRecalculationPort extends BudgetRecalculationPort {
  /**
   * The `ending_balance` of each budget once `sideAccounts` apply, written
   * nowhere, so a failure leaves nothing behind. A budget holding an
   * undecryptable amount is left out: `persistEndingBalances` keeps its
   * stored result, as `recalculate` does.
   */
  computeEndingBalances(
    budgetIds: readonly string[],
    sideAccounts: readonly NamedSideAccount[],
  ): Promise<EndingBalanceResult[]>;

  persistEndingBalances(results: readonly EndingBalanceResult[]): Promise<void>;
}
