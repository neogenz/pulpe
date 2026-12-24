import type { BudgetPeriod } from 'pulpe-shared';
import type { BudgetLine } from '@modules/budget-line/domain/budget-line.entity';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { NamedSideAccount } from '@common/utils/side-accounts';
import type { DriftHistory } from './drift-history';
import type { Database, Tables } from '../../../types/database.types';

export type BudgetRow = Tables<'monthly_budget'>;
export type BudgetLineRow = Tables<'budget_line'>;
export type TransactionRow = Tables<'transaction'>;

type TransactionKind = Database['public']['Enums']['transaction_kind'];

export interface BudgetAggregates {
  totalExpenses: number;
  totalSavings: number;
  totalIncome: number;
}

/**
 * Domain entity for a monthly budget — camelCase, decrypted plain numbers.
 *
 * Repos return this shape. Use cases work with this. The mapper converts to API DTOs.
 */
export interface Budget {
  id: string;
  userId: string | null;
  templateId: string;
  month: number;
  year: number;
  description: string;
  endingBalance: number | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Lightweight budget shape used for rollover computation.
 * `endingBalance` is decrypted by the repo before return.
 */
export interface BudgetForRollover {
  id: string;
  month: number;
  year: number;
  endingBalance: number | null;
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

/**
 * Domain composite — `Budget` enriched with the rolling computed `remaining` value
 * (used by `find-all-budgets` to return the dashboard list).
 */
export interface BudgetWithRemaining extends Budget {
  remaining: number;
}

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

/**
 * Domain item for the sparse budget endpoint — bundles a budget with the field
 * selection requested and the (optional) precomputed aggregates / rollover.
 */
export interface SparseBudgetItem {
  budget: Budget;
  requestedFields: string[];
  aggregates?: BudgetAggregates;
  rollover?: number;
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

/** Slim strict-decrypt projection consumed by the recalculation formula. */
export interface BudgetDataForRecalc {
  budgetLines: { id: string; kind: TransactionKind; amount: number }[];
  transactions: {
    kind: TransactionKind;
    amount: number;
    budgetLineId: string | null;
  }[];
}

export interface GenerateBudgetsAtomicallyResult {
  createdBudgetIds: string[];
  skippedMonths: { month: number; year: number }[];
}

export interface MaterializedBudgetPeriod extends BudgetPeriod {
  id: string;
}
