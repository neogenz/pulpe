import type { ErrorDefinition } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import type { RecalculateBudgetBalancesUseCase } from './recalculate-budget-balances.use-case';

/**
 * Recalculates months whose rows are already committed: a failure is a critical
 * partial failure, since the rows stay written and only the stored balances are
 * stale.
 */
export async function recalculateAfterCommit(
  recalculation: Pick<RecalculateBudgetBalancesUseCase, 'recalculate'>,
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
