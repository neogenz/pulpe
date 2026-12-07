import {
  type Budget,
  type BudgetLine,
  type SeparatedAccountMovements,
  type Transaction,
} from 'pulpe-shared';

/** `budgetLines` and `transactions` are the budget side; the rest sits in `separatedAccounts`. */
export type BudgetDetailsViewModel = {
  transactions: Transaction[];
  budgetLines: BudgetLine[];
  separatedAccounts: SeparatedAccountMovements[];
} & Budget;
