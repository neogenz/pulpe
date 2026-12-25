import type { Budget, BudgetPeriod } from 'pulpe-shared';
import type { BudgetLine } from '@modules/budget-line/domain/budget-line.entity';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { NamedSideAccount } from '@common/utils/side-accounts';
import type {
  DriftHistory,
  HistoryLine,
  HistoryTransaction,
} from './drift-history';
import type { Tables } from '../../../types/database.types';

export type BudgetRow = Tables<'monthly_budget'>;
export type BudgetLineRow = Tables<'budget_line'>;
export type TransactionRow = Tables<'transaction'>;

/** The API shape itself: the repository decrypts `endingBalance` and leaves it out when none is stored. */
export type { Budget };

/** Which months of the session user a list reads: all of them when empty. */
export interface MonthFilter {
  /** Used alone: the other fields are ignored. */
  ids?: readonly string[];
  year?: number;
  /** Newest first. */
  limit?: number;
  offset?: number;
}

/** What counts in the totals of a month, separated accounts left out. */
export interface MonthMovements {
  budgetLines: HistoryLine[];
  transactions: HistoryTransaction[];
  /** An amount could not be decrypted and counts 0: do not store a total of this month. */
  hasUnreadableAmount: boolean;
}

/**
 * Composite read result for a single budget plus its decrypted lines + transactions.
 * Used by `find-budget-with-details` and `export-all-budgets`.
 */
export interface BudgetWithRelations {
  budget: Budget;
  budgetLines: BudgetLine[];
  transactions: Transaction[];
  /** Every account of the caller, to tell which movements are on the budget side. */
  accounts: readonly NamedSideAccount[];
}

/** The movements of one separated account for a month (PUL-388). */
export interface SeparatedAccountSection {
  accountId: string;
  accountName: string;
  budgetLines: BudgetLine[];
  transactions: Transaction[];
}

/** What is left to point on the separated accounts in one earlier month (PUL-391). */
export interface EarlierSeparatedMonth {
  budgetId: string;
  month: number;
  year: number;
  separatedAccounts: SeparatedAccountSection[];
}

/** A month of the full list; its totals are absent when one of its amounts could not be read. */
export type ListedBudget = Budget &
  Pick<BudgetMonthSummary, 'remaining'> &
  Partial<
    Pick<BudgetMonthSummary, 'totalIncome' | 'totalExpenses' | 'totalSavings'>
  >;

/**
 * Domain composite — `Budget` plus full relations and rollover/previousBudgetId.
 * Used by `find-budget-with-details`.
 */
export interface BudgetWithDetails {
  budget: Budget;
  /** The budget side only: a separated account's movements are in `separatedAccounts`. */
  budgetLines: BudgetLine[];
  transactions: Transaction[];
  separatedAccounts: SeparatedAccountSection[];
  rollover: number;
  previousBudgetId: string | null;
  history?: DriftHistory | null;
  checkingDays?: Record<string, number>;
}

/**
 * Domain composite for the export payload — `BudgetWithDetails` plus `remaining`.
 */
export interface BudgetForExport extends BudgetWithDetails {
  remaining: number;
}

/** One month seen from the outside: the five totals the app puts on screen. */
export interface BudgetMonthSummary {
  readonly id: string;
  readonly month: number;
  readonly year: number;
  readonly totalIncome: number;
  readonly totalExpenses: number;
  readonly totalSavings: number;
  readonly rollover: number;
  readonly remaining: number;
}

export interface EnsureBudgetsResult {
  /** Key `${month}/${year}` → budgetId (existing or newly created). */
  budgetIdByPeriod: Map<string, string>;
  /** Budgets auto-created from the default template during this call. */
  createdBudgets: Budget[];
  /** Periods with no budget and no default template to create one from. */
  skippedMonths: BudgetPeriod[];
}

export interface EndingBalanceResult {
  budgetId: string;
  endingBalance: number;
}

export interface GenerateBudgetsAtomicallyResult {
  createdBudgetIds: string[];
  skippedMonths: { month: number; year: number }[];
}

export interface MaterializedBudgetPeriod extends BudgetPeriod {
  id: string;
}
