/**
 * @fileoverview The month as the API sends it, flat or by side. Not a mirrored
 * formula: `splitBySide` decides the side, these only arrange the rows. iOS
 * arranges its own shape in `ios/Pulpe/Domain/Store/MonthMovements.swift`.
 */

import type {
  BudgetLine,
  SeparatedAccountMovements,
  Transaction,
} from '../../schemas.js';
import { splitBySide } from './account-sides.js';

interface SectionedLedger {
  budgetLines: BudgetLine[];
  transactions: Transaction[];
  separatedAccounts: SeparatedAccountMovements[];
}

/** Both sides in one ledger, so a mutation finds a row wherever it sits. */
export function flattenSections<T extends SectionedLedger>(details: T): T {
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
export function placeBySide<T extends SectionedLedger>(
  flat: T,
  accountNames: ReadonlyMap<string, string>,
): T {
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
