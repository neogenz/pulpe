import type { ErrorDefinition } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import type { NamedSideAccount } from '@common/utils/side-accounts';

export const BUDGET_RECALCULATION_PORT = Symbol('BUDGET_RECALCULATION_PORT');

export interface EndingBalanceResult {
  budgetId: string;
  endingBalance: number;
}

export interface BudgetRecalculationPort {
  recalculate(budgetId: string): Promise<void>;
}

/**
 * Recalculates months whose rows are already committed: a failure is a critical
 * partial failure, since the rows stay written and only the stored balances are
 * stale.
 */
export async function recalculateAfterCommit(
  recalculation: BudgetRecalculationPort,
  budgetIds: readonly string[],
  errorDefinition: ErrorDefinition,
  context: Record<string, unknown>,
  details?: Record<string, unknown>,
): Promise<void> {
  try {
    await Promise.all(budgetIds.map((id) => recalculation.recalculate(id)));
  } catch (cause) {
    throw new BusinessException(
      errorDefinition,
      details,
      { ...context, severity: 'critical', partialFailure: true },
      { cause },
    );
  }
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
