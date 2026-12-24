import {
  periodIndex,
  separatedAccountIds,
  splitBySide,
  type BudgetPeriod,
} from 'pulpe-shared';
import type { NamedSideAccount } from '@common/utils/side-accounts';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { BudgetLine } from '@modules/budget-line/domain/budget-line.entity';
import type {
  EarlierSeparatedMonth,
  SeparatedAccountSection,
} from './budget.entity';

/**
 * A month cut by side: the budget's movements, and one section per separated
 * account that has some (archived ones included), sorted by account name.
 * Without a separated account the budget side is the input, in its order.
 */
export function separatedSections(
  budgetLines: BudgetLine[],
  transactions: Transaction[],
  accounts: readonly NamedSideAccount[],
): {
  budgetLines: BudgetLine[];
  transactions: Transaction[];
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

/**
 * What is left to point on each separated account in the months strictly
 * before `before`, newest first (PUL-391 decision D): its prévisions unchecked
 * or holding an unchecked real, with all their reals (pointing the prévision
 * moves the value by what is not pointed yet), and its unchecked free
 * movements. Accounts and months with nothing left are left out.
 */
export function earlierSeparatedMonths(
  budgets: readonly (BudgetPeriod & { id: string })[],
  budgetLines: BudgetLine[],
  transactions: Transaction[],
  accounts: readonly NamedSideAccount[],
  before: BudgetPeriod,
): EarlierSeparatedMonth[] {
  return budgets
    .filter((budget) => periodIndex(budget) < periodIndex(before))
    .sort((a, b) => periodIndex(b) - periodIndex(a))
    .flatMap(({ id, month, year }) => {
      const { separatedAccounts } = separatedSections(
        budgetLines.filter((line) => line.budgetId === id),
        transactions.filter((transaction) => transaction.budgetId === id),
        accounts,
      );
      const left = separatedAccounts.flatMap(leftToPoint);
      return left.length === 0
        ? []
        : [{ budgetId: id, month, year, separatedAccounts: left }];
    });
}

function leftToPoint(
  section: SeparatedAccountSection,
): SeparatedAccountSection[] {
  const budgetLines = section.budgetLines.filter(
    (line) =>
      line.checkedAt === null ||
      section.transactions.some(
        (real) => real.budgetLineId === line.id && real.checkedAt === null,
      ),
  );
  const openIds = new Set(budgetLines.map((line) => line.id));
  const transactions = section.transactions.filter((transaction) =>
    transaction.budgetLineId === null
      ? transaction.checkedAt === null
      : openIds.has(transaction.budgetLineId),
  );
  return budgetLines.length + transactions.length === 0
    ? []
    : [{ ...section, budgetLines, transactions }];
}
