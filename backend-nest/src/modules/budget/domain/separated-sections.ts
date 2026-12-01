import { separatedAccountIds, splitBySide } from 'pulpe-shared';
import type { NamedSideAccount } from '@common/utils/side-accounts';
import type {
  BudgetLineDecrypted,
  SeparatedAccountSection,
  TransactionDecrypted,
} from './budget.entity';

/**
 * A month cut by side: the budget's movements, and one section per separated
 * account that has some (archived ones included), sorted by account name.
 * Without a separated account the budget side is the input, in its order.
 */
export function separatedSections(
  budgetLines: BudgetLineDecrypted[],
  transactions: TransactionDecrypted[],
  accounts: readonly NamedSideAccount[],
): {
  budgetLines: BudgetLineDecrypted[];
  transactions: TransactionDecrypted[];
  separatedAccounts: SeparatedAccountSection[];
} {
  const { budget, separated } = splitBySide(
    budgetLines,
    transactions,
    separatedAccountIds(accounts),
  );
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const separatedAccounts = [...separated].map(([accountId, section]) => ({
    accountId,
    accountName: names.get(accountId) ?? '',
    ...section,
  }));
  separatedAccounts.sort((a, b) =>
    a.accountName.localeCompare(b.accountName, 'fr'),
  );
  return { ...budget, separatedAccounts };
}
