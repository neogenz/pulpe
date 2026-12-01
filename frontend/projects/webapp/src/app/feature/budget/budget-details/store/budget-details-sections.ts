import { splitBySide } from 'pulpe-shared';
import type { BudgetDetailsViewModel } from '../view-models/budget-details.view-model';

/** Both sides in one ledger, so a mutation finds a row wherever it sits. */
export function flattenSections(
  details: BudgetDetailsViewModel,
): BudgetDetailsViewModel {
  return {
    ...details,
    budgetLines: [
      ...details.budgetLines,
      ...details.separatedAccounts.flatMap((section) => section.budgetLines),
    ],
    transactions: [
      ...details.transactions,
      ...details.separatedAccounts.flatMap((section) => section.transactions),
    ],
    separatedAccounts: [],
  };
}

/**
 * Puts a flat ledger back on its side by `movementSide`, one section per
 * separated account that has a movement, sorted by name like the server.
 * `accountNames` maps every separated account id to its name.
 */
export function placeBySide(
  flat: BudgetDetailsViewModel,
  accountNames: ReadonlyMap<string, string>,
): BudgetDetailsViewModel {
  const { budget, separated } = splitBySide(
    flat.budgetLines,
    flat.transactions,
    new Set(accountNames.keys()),
  );
  return {
    ...flat,
    ...budget,
    separatedAccounts: [...separated]
      .map(([accountId, section]) => ({
        accountId,
        accountName: accountNames.get(accountId) ?? '',
        ...section,
      }))
      .sort((a, b) => a.accountName.localeCompare(b.accountName, 'fr')),
  };
}
