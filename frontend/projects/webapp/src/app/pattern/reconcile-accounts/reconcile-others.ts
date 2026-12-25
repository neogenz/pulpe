import type {
  PointableItems,
  SeparatedAccountMovements,
  Transaction,
} from 'pulpe-shared';

import {
  calculateAllConsumptions,
  isLineEffectivelyChecked,
} from '@core/budget';

/**
 * What « Voir les autres » offers: the items the budget lists under « À pointer »,
 * where a checked prévision hides its movements.
 */
export function shownToPoint(ledger: {
  readonly transactions: readonly Transaction[];
  readonly separatedAccounts: readonly SeparatedAccountMovements[];
}) {
  return ({ budgetLines, transactions }: PointableItems): PointableItems => {
    // Pointed movements count too: an income already consumed a withdrawal.
    const consumption = calculateAllConsumptions(
      [...budgetLines],
      [
        ...ledger.transactions,
        ...ledger.separatedAccounts.flatMap((s) => s.transactions),
      ],
    );
    const lines = budgetLines.filter(
      (line) => !isLineEffectivelyChecked(line, consumption),
    );
    const lineIds = new Set(lines.map(({ id }) => id));
    return {
      budgetLines: lines,
      transactions: transactions.filter(
        ({ checkedAt, budgetLineId }) =>
          checkedAt === null &&
          (budgetLineId === null || lineIds.has(budgetLineId)),
      ),
    };
  };
}
